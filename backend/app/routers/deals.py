import json
from html import escape
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models.listing import Listing
from app.models.trade import Chat, Deal, DealEvent, DealVersion, Message
from app.models.user import User, UserKycPrivate
from app.schemas.trade import (
    DealCreateRequest,
    DealDetailOut,
    DealDraftRequest,
    DealEventOut,
    DealOut,
    DealTransitionRequest,
    DealVersionOut,
)
from app.services.pool_lifecycle import commit_reserved_stock, reserve_listing_stock_or_raise
from app.services.pool_matcher import get_available_qty_kg
from app.services.pricing_units import refresh_user_trust_scores


router = APIRouter(prefix="/api/deals", tags=["deals"])

VALID_TRANSITIONS = {
    "DRAFT": {"OFFERED", "CANCELLED"},
    "OFFERED": {"COUNTERED", "ACCEPTED", "CANCELLED"},
    "COUNTERED": {"COUNTERED", "ACCEPTED", "CANCELLED"},
    "ACCEPTED": {"IN_DELIVERY", "CANCELLED", "DISPUTED"},
    "IN_DELIVERY": {"DELIVERED", "DISPUTED", "CANCELLED"},
    "DELIVERED": {"PAID", "DISPUTED"},
    "PAID": {"CLOSED", "DISPUTED"},
    "DISPUTED": {"PAID", "CLOSED", "CANCELLED"},
    "CLOSED": set(),
    "CANCELLED": set(),
}

ACCEPTED_PHONE_STATES = {"ACCEPTED", "IN_DELIVERY", "DELIVERED", "PAID", "CLOSED"}


def _record_deal_version(
    deal: Deal,
    proposed_by: str,
    qty_kg: float,
    price_per_kg: float,
    db: Session,
    pickup_location: Optional[str] = None,
    delivery_date: Optional[str] = None,
    extra_terms: Optional[dict] = None,
) -> DealVersion:
    ver = DealVersion(
        deal_id=deal.id,
        version_no=deal.current_version_no,
        proposed_by=proposed_by,
        qty_kg=round(qty_kg, 3),
        price_per_kg=round(price_per_kg, 2),
        pickup_location=pickup_location,
        delivery_date=delivery_date,
        terms_json=json.dumps(extra_terms or {"payment_mode": "protected_payment_sandbox"}),
    )
    db.add(ver)
    return ver


def _record_deal_event(
    deal: Deal,
    actor_id: str,
    from_state: Optional[str],
    to_state: str,
    db: Session,
    note: Optional[str] = None,
) -> DealEvent:
    ev = DealEvent(
        deal_id=deal.id,
        actor_id=actor_id,
        from_state=from_state,
        to_state=to_state,
        note=note,
    )
    db.add(ev)
    return ev


def complete_deal_atomic(deal: Deal, db: Session) -> Deal:
    """Mark a deal completed, release protected sandbox payment, and atomically update ledgers."""
    if deal.deal_status == "completed" and deal.workflow_state in {"PAID", "CLOSED"}:
        return deal
    if deal.deal_status == "cancelled" or deal.workflow_state == "CANCELLED":
        raise HTTPException(status_code=400, detail="Cannot complete a cancelled deal")

    seller = db.query(User).filter(User.id == deal.seller_id).first()
    buyer = db.query(User).filter(User.id == deal.buyer_id).first()

    prev_state = deal.workflow_state
    deal.deal_status = "completed"
    deal.workflow_state = "CLOSED"
    deal.escrow_status = "released"
    deal.payment_protection_status = "protected_sandbox_released"

    if seller:
        seller.total_sold_kg = round(seller.total_sold_kg + deal.agreed_qty_kg, 3)
        seller.total_deals += 1
        seller.on_time_count = int(getattr(seller, "on_time_count", 0) or 0) + 1
        refresh_user_trust_scores(seller, seller_value_inr=deal.total_amount)

    if buyer:
        buyer.total_bought_kg = round(buyer.total_bought_kg + deal.agreed_qty_kg, 3)
        buyer.total_deals += 1
        buyer.on_time_count = int(getattr(buyer, "on_time_count", 0) or 0) + 1
        refresh_user_trust_scores(buyer, buyer_value_inr=deal.total_amount)

    if prev_state != "CLOSED":
        _record_deal_event(
            deal,
            deal.buyer_id,
            prev_state,
            "CLOSED",
            db,
            note="Surakshit Bhugtan (Sandbox) released & deal closed.",
        )

    return deal


def _build_deal_detail(deal: Deal, current_user: User, db: Session) -> DealDetailOut:
    versions = (
        db.query(DealVersion)
        .filter(DealVersion.deal_id == deal.id)
        .order_by(DealVersion.version_no.asc())
        .all()
    )
    events = (
        db.query(DealEvent)
        .filter(DealEvent.deal_id == deal.id)
        .order_by(DealEvent.created_at.asc())
        .all()
    )
    partner_phone: Optional[str] = None
    if (
        deal.workflow_state in ACCEPTED_PHONE_STATES
        and deal.buyer_confirmed
        and deal.seller_confirmed
        and deal.share_phone_after_accept
    ):
        partner_id = deal.seller_id if current_user.id == deal.buyer_id else deal.buyer_id
        partner_kyc = db.query(UserKycPrivate).filter(UserKycPrivate.user_id == partner_id).first()
        if partner_kyc and partner_kyc.phone_private:
            partner_phone = partner_kyc.phone_private

    base = DealOut.model_validate(deal).model_dump()
    return DealDetailOut(
        **base,
        versions=[DealVersionOut.model_validate(v) for v in versions],
        events=[DealEventOut.model_validate(e) for e in events],
        partner_phone_revealed=partner_phone,
        is_sandbox_payment=True,
    )


@router.get("", response_model=List[DealOut])
def list_my_deals(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all deals where the authenticated user is buyer or seller."""
    deals = (
        db.query(Deal)
        .filter((Deal.buyer_id == current_user.id) | (Deal.seller_id == current_user.id))
        .order_by(Deal.created_at.desc())
        .all()
    )
    return [DealOut.model_validate(d) for d in deals]


@router.get("/{deal_id}", response_model=DealOut)
def get_deal(
    deal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch a single deal for a participating user."""
    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if current_user.id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized to view this deal")
    return DealOut.model_validate(deal)


@router.get("/{deal_id}/detail", response_model=DealDetailOut)
def get_deal_detail(
    deal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch versioned deal ledger, append-only events, and conditional phone reveal."""
    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if current_user.id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized to view this deal")
    return _build_deal_detail(deal, current_user, db)


@router.post("/draft", response_model=DealDetailOut, status_code=status.HTTP_201_CREATED)
def create_versioned_deal_draft(
    payload: DealDraftRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a versioned digital deal in DRAFT or OFFERED state (requires other party confirm to bind)."""
    chat = db.query(Chat).filter(Chat.id == payload.chat_id).first()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    if current_user.id not in {chat.buyer_id, chat.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized for this chat")

    listing = db.query(Listing).filter(Listing.id == payload.listing_id).first()
    if not listing or listing.status != "active":
        raise HTTPException(status_code=400, detail="Listing not found or inactive")
    if chat.listing_id != listing.id:
        raise HTTPException(status_code=400, detail="Listing does not match the specified chat")
    if payload.qty_kg < listing.min_order_kg:
        raise HTTPException(
            status_code=400,
            detail=f"qty_kg ({payload.qty_kg}) is below minimum order ({listing.min_order_kg} kg)",
        )
    avail_kg = get_available_qty_kg(listing)
    if payload.qty_kg > avail_kg:
        raise HTTPException(status_code=400, detail=f"Requested qty exceeds available stock ({avail_kg:g} kg)")

    initial_state = "OFFERED" if payload.submit_immediately else "DRAFT"
    is_buyer = current_user.id == chat.buyer_id
    total_amount = round(payload.qty_kg * payload.price_per_kg, 2)

    deal = Deal(
        listing_id=listing.id,
        chat_id=chat.id,
        buyer_id=chat.buyer_id,
        seller_id=chat.seller_id,
        agreed_qty_kg=round(payload.qty_kg, 3),
        agreed_price_per_kg=round(payload.price_per_kg, 2),
        total_amount=total_amount,
        escrow_status="held",
        payment_protection_status="protected_sandbox_pending",
        deal_status="pending_confirm",
        workflow_state=initial_state,
        current_version_no=1,
        buyer_confirmed=is_buyer and payload.submit_immediately,
        seller_confirmed=(not is_buyer) and payload.submit_immediately,
        share_phone_after_accept=payload.share_phone_after_accept,
        is_rated=False,
    )
    db.add(deal)
    db.flush()

    _record_deal_version(
        deal,
        proposed_by=current_user.id,
        qty_kg=payload.qty_kg,
        price_per_kg=payload.price_per_kg,
        db=db,
        pickup_location=payload.pickup_location or listing.district,
        delivery_date=payload.delivery_date,
    )
    _record_deal_event(
        deal,
        actor_id=current_user.id,
        from_state=None,
        to_state=initial_state,
        db=db,
        note=payload.note or f"Deal v1 created ({initial_state}).",
    )
    db.commit()
    db.refresh(deal)
    return _build_deal_detail(deal, current_user, db)


@router.post("/{deal_id}/transition", response_model=DealDetailOut)
def transition_deal_state(
    deal_id: str,
    payload: DealTransitionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Advance digital deal workflow with append-only versioning and atomic stock locking."""
    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if current_user.id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized for this deal")

    action_to_state = {
        "offer": "OFFERED",
        "counter": "COUNTERED",
        "accept": "ACCEPTED",
        "start_delivery": "IN_DELIVERY",
        "mark_delivered": "DELIVERED",
        "mark_paid": "PAID",
        "close": "CLOSED",
        "cancel": "CANCELLED",
        "dispute": "DISPUTED",
    }
    target_state = action_to_state[payload.action]
    current_state = deal.workflow_state
    if target_state not in VALID_TRANSITIONS.get(current_state, set()):
        raise HTTPException(
            status_code=400,
            detail=f"Invalid deal transition from {current_state} to {target_state}",
        )

    is_buyer = current_user.id == deal.buyer_id
    if payload.share_phone_after_accept is not None:
        deal.share_phone_after_accept = payload.share_phone_after_accept

    if target_state == "OFFERED":
        deal.buyer_confirmed = is_buyer
        deal.seller_confirmed = not is_buyer
        deal.workflow_state = "OFFERED"
    elif target_state == "COUNTERED":
        new_qty = payload.qty_kg or deal.agreed_qty_kg
        new_price = payload.price_per_kg or deal.agreed_price_per_kg
        deal.current_version_no += 1
        deal.agreed_qty_kg = round(new_qty, 3)
        deal.agreed_price_per_kg = round(new_price, 2)
        deal.total_amount = round(new_qty * new_price, 2)
        deal.buyer_confirmed = is_buyer
        deal.seller_confirmed = not is_buyer
        deal.workflow_state = "COUNTERED"
        _record_deal_version(
            deal,
            proposed_by=current_user.id,
            qty_kg=new_qty,
            price_per_kg=new_price,
            db=db,
            pickup_location=payload.pickup_location,
            delivery_date=payload.delivery_date,
        )
    elif target_state == "ACCEPTED":
        if is_buyer:
            deal.buyer_confirmed = True
        else:
            deal.seller_confirmed = True
        if not (deal.buyer_confirmed and deal.seller_confirmed):
            raise HTTPException(
                status_code=400,
                detail="Both buyer and seller must confirm the latest deal version before binding.",
            )
        listing = db.query(Listing).filter(Listing.id == deal.listing_id).first()
        if not listing or listing.status != "active":
            raise HTTPException(status_code=400, detail="Listing is no longer active")
        reserve_listing_stock_or_raise(listing, deal.agreed_qty_kg, db=db, deal_id=deal.id)
        commit_reserved_stock(listing, deal.agreed_qty_kg, db=db, deal_id=deal.id)
        if get_available_qty_kg(listing) <= 0:
            listing.status = "sold_out"
        deal.workflow_state = "ACCEPTED"
        deal.deal_status = "locked"
        deal.payment_protection_status = "protected_sandbox_held"
        db.add(
            Message(
                chat_id=deal.chat_id,
                sender_id=current_user.id,
                message_type="system",
                content=(
                    f"Deal v{deal.current_version_no} ACCEPTED: {deal.agreed_qty_kg:g} kg @ "
                    f"₹{deal.agreed_price_per_kg:g}/kg (Surakshit Bhugtan SANDBOX Held: ₹{deal.total_amount:g})"
                ),
                source_lang=current_user.preferred_language,
            )
        )
    elif target_state == "IN_DELIVERY":
        deal.workflow_state = "IN_DELIVERY"
        deal.deal_status = "in_transit"
    elif target_state == "DELIVERED":
        deal.workflow_state = "DELIVERED"
    elif target_state == "PAID":
        deal.workflow_state = "PAID"
        deal.escrow_status = "released"
        deal.payment_protection_status = "protected_sandbox_released"
    elif target_state == "CLOSED":
        complete_deal_atomic(deal, db)
    elif target_state == "CANCELLED":
        deal.workflow_state = "CANCELLED"
        deal.deal_status = "cancelled"
        deal.payment_protection_status = "protected_sandbox_refunded"
        listing = db.query(Listing).filter(Listing.id == deal.listing_id).first()
        if listing and current_state in {"ACCEPTED", "IN_DELIVERY", "DISPUTED"}:
            listing.committed_qty_kg = max(
                0.0, round((getattr(listing, "committed_qty_kg", 0.0) or 0.0) - deal.agreed_qty_kg, 3)
            )
            if listing.status == "sold_out" and get_available_qty_kg(listing) > 0:
                listing.status = "active"
        current_user.cancellation_count = int(getattr(current_user, "cancellation_count", 0) or 0) + 1
        refresh_user_trust_scores(current_user)
    elif target_state == "DISPUTED":
        deal.workflow_state = "DISPUTED"
        partner_id = deal.seller_id if is_buyer else deal.buyer_id
        partner = db.query(User).filter(User.id == partner_id).first()
        if partner:
            partner.complaint_count = int(getattr(partner, "complaint_count", 0) or 0) + 1
            refresh_user_trust_scores(partner)

    if target_state != "CLOSED":
        _record_deal_event(
            deal,
            actor_id=current_user.id,
            from_state=current_state,
            to_state=target_state,
            db=db,
            note=payload.note or f"Transition {current_state} -> {target_state}",
        )

    db.commit()
    db.refresh(deal)
    return _build_deal_detail(deal, current_user, db)


@router.get("/{deal_id}/summary", response_class=HTMLResponse)
def download_deal_summary_html(
    deal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Generate a printable Hindi + English HTML summary of the versioned digital deal."""
    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if current_user.id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized")

    versions = (
        db.query(DealVersion)
        .filter(DealVersion.deal_id == deal.id)
        .order_by(DealVersion.version_no.asc())
        .all()
    )
    events = (
        db.query(DealEvent)
        .filter(DealEvent.deal_id == deal.id)
        .order_by(DealEvent.created_at.asc())
        .all()
    )
    listing = db.query(Listing).filter(Listing.id == deal.listing_id).first()
    crop_name = escape(listing.crop_name if listing else "Crop")
    buyer_name = escape(deal.buyer.name if deal.buyer else deal.buyer_id)
    seller_name = escape(deal.seller.name if deal.seller else deal.seller_id)

    ver_rows = "".join(
        f"<tr><td>v{v.version_no}</td><td>{v.qty_kg:g} kg ({v.qty_kg/100:g} Qtl)</td>"
        f"<td>₹{v.price_per_kg:g}/kg</td><td>{escape(v.pickup_location or '-')}</td><td>{v.created_at}</td></tr>"
        for v in versions
    ) or f"<tr><td>v1</td><td>{deal.agreed_qty_kg:g} kg</td><td>₹{deal.agreed_price_per_kg:g}/kg</td><td>-</td><td>{deal.created_at}</td></tr>"

    ev_rows = "".join(
        f"<li><b>{escape(e.to_state)}</b> — {escape(e.note or '')} ({e.created_at})</li>"
        for e in events
    ) or f"<li><b>{escape(deal.workflow_state)}</b> ({deal.created_at})</li>"

    html = f"""<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8" />
<title>KisanSetu डिजिटल डील सारांश — {escape(deal.id[:8])}</title>
<style>
  body {{ font-family: Arial, sans-serif; max-width: 820px; margin: 24px auto; padding: 16px; color: #1f2937; }}
  .badge {{ display:inline-block; background:#fef3c7; color:#92400e; padding:4px 10px; border-radius:6px; font-weight:bold; }}
  table {{ width:100%; border-collapse: collapse; margin-top:12px; }}
  th, td {{ border:1px solid #d1d5db; padding:8px; text-align:left; font-size:14px; }}
  th {{ background:#f3f4f6; }}
  .btn {{ background:#166534; color:white; border:none; padding:10px 18px; border-radius:8px; cursor:pointer; font-size:15px; }}
  @media print {{ .no-print {{ display:none; }} }}
</style>
</head>
<body>
  <div class="no-print" style="text-align:right;margin-bottom:12px;">
    <button class="btn" onclick="window.print()">प्रिंट / PDF सेव करें</button>
  </div>
  <h1>KisanSetu डिजिटल डील रिकॉर्ड / Digital Deal Summary</h1>
  <span class="badge">SANDBOX / डेमो — सुरक्षित भुगतान (सैंडबॉक्स)</span>
  <p><b>डील ID:</b> {escape(deal.id)}<br/>
     <b>स्थिति (State):</b> {escape(deal.workflow_state)} (वर्ज़न v{deal.current_version_no})<br/>
     <b>फ़सल:</b> {crop_name}<br/>
     <b>विक्रेता:</b> {seller_name} | <b>खरीदार:</b> {buyer_name}<br/>
     <b>मात्रा:</b> {deal.agreed_qty_kg:g} kg ({deal.agreed_qty_kg/100:g} क्विंटल) @ ₹{deal.agreed_price_per_kg:g}/kg (₹{deal.agreed_price_per_kg*100:g}/क्विंटल)<br/>
     <b>कुल राशि:</b> ₹{deal.total_amount:g} ({escape(deal.payment_protection_status)})</p>
  <h3>डील वर्ज़न इतिहास (Append-Only Revisions)</h3>
  <table><thead><tr><th>वर्ज़न</th><th>मात्रा</th><th>दर</th><th>पिकअप</th><th>समय</th></tr></thead><tbody>{ver_rows}</tbody></table>
  <h3>डील घटना लॉग (Audit Events)</h3>
  <ul>{ev_rows}</ul>
  <p style="font-size:12px;color:#6b7280;margin-top:24px;">यह रिकॉर्ड डेमो/सैंडबॉक्स मोड में जनरेट हुआ है। आधार नंबर या कार्ड/UPI पिन कभी स्टोर नहीं किए जाते।</p>
</body>
</html>"""
    return HTMLResponse(content=html)


@router.post("", response_model=DealOut, status_code=status.HTTP_201_CREATED)
def lock_deal(
    payload: DealCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lock a deal from chat/offer atomically, hold sandbox protected payment, and commit listing stock."""
    chat = db.query(Chat).filter(Chat.id == payload.chat_id).first()
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    if current_user.id not in {chat.buyer_id, chat.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized to lock a deal in this chat")

    listing = db.query(Listing).filter(Listing.id == payload.listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    if listing.status != "active":
        raise HTTPException(status_code=400, detail="Listing is not active")
    if chat.listing_id != listing.id:
        raise HTTPException(status_code=400, detail="Listing does not match the specified chat")

    if payload.agreed_qty_kg < listing.min_order_kg:
        raise HTTPException(
            status_code=400,
            detail=f"agreed_qty_kg ({payload.agreed_qty_kg}) is below minimum order ({listing.min_order_kg} kg)",
        )

    total_amount = round(payload.agreed_qty_kg * payload.agreed_price_per_kg, 2)
    deal = Deal(
        listing_id=listing.id,
        chat_id=chat.id,
        buyer_id=chat.buyer_id,
        seller_id=chat.seller_id,
        agreed_qty_kg=round(payload.agreed_qty_kg, 3),
        agreed_price_per_kg=round(payload.agreed_price_per_kg, 2),
        total_amount=total_amount,
        escrow_status="held",
        payment_protection_status="protected_sandbox_held",
        deal_status="locked",
        workflow_state="ACCEPTED",
        current_version_no=1,
        buyer_confirmed=True,
        seller_confirmed=True,
        share_phone_after_accept=True,
        is_rated=False,
    )
    db.add(deal)
    db.flush()

    reserve_listing_stock_or_raise(listing, payload.agreed_qty_kg, db=db, deal_id=deal.id)
    commit_reserved_stock(listing, payload.agreed_qty_kg, db=db, deal_id=deal.id)
    if get_available_qty_kg(listing) <= 0:
        listing.status = "sold_out"

    _record_deal_version(
        deal,
        proposed_by=current_user.id,
        qty_kg=deal.agreed_qty_kg,
        price_per_kg=deal.agreed_price_per_kg,
        db=db,
        pickup_location=listing.district or listing.seller.district,
    )
    _record_deal_event(
        deal,
        actor_id=current_user.id,
        from_state="OFFERED",
        to_state="ACCEPTED",
        db=db,
        note="Locked directly from negotiated chat offer.",
    )

    system_msg = Message(
        chat_id=chat.id,
        sender_id=current_user.id,
        message_type="system",
        content=(
            f"Deal locked: {deal.agreed_qty_kg:g} kg @ ₹{deal.agreed_price_per_kg:g}/kg "
            f"(Surakshit Bhugtan SANDBOX Held: ₹{total_amount:g})"
        ),
        source_lang=current_user.preferred_language,
    )
    db.add(system_msg)

    db.commit()
    db.refresh(deal)
    return DealOut.model_validate(deal)


@router.post("/{deal_id}/complete", response_model=DealOut)
def complete_deal(
    deal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Direct deal completion shortcut releasing sandbox protected payment and updating ledger totals."""
    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if current_user.id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized for this deal")
    if deal.deal_status == "completed":
        raise HTTPException(status_code=400, detail="Deal is already completed")

    complete_deal_atomic(deal, db)
    if deal.logistics and deal.logistics.delivery_status != "delivered":
        deal.logistics.delivery_status = "delivered"

    db.commit()
    db.refresh(deal)
    return DealOut.model_validate(deal)
