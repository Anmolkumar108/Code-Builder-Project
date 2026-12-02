from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models.listing import Listing
from app.models.trade import Chat, Deal, Message
from app.models.user import User
from app.schemas.trade import DealCreateRequest, DealOut
from app.services.pool_matcher import get_available_qty_kg
from app.services.pricing_units import compute_trust_score


router = APIRouter(prefix="/api/deals", tags=["deals"])


def complete_deal_atomic(deal: Deal, db: Session) -> Deal:
    """Mark a deal completed, release escrow, and atomically update buyer/seller ledgers."""
    if deal.deal_status == "completed":
        return deal
    if deal.deal_status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot complete a cancelled deal")

    seller = db.query(User).filter(User.id == deal.seller_id).first()
    buyer = db.query(User).filter(User.id == deal.buyer_id).first()

    deal.deal_status = "completed"
    deal.escrow_status = "released"

    if seller:
        seller.total_sold_kg = round(seller.total_sold_kg + deal.agreed_qty_kg, 3)
        seller.total_deals += 1
        seller.trust_score = compute_trust_score(
            is_aadhaar_verified=seller.is_aadhaar_verified,
            total_deals=seller.total_deals,
            avg_rating=seller.avg_rating,
            rating_count=seller.rating_count,
            has_location_profile=True,
        )

    if buyer:
        buyer.total_bought_kg = round(buyer.total_bought_kg + deal.agreed_qty_kg, 3)
        buyer.total_deals += 1
        buyer.trust_score = compute_trust_score(
            is_aadhaar_verified=buyer.is_aadhaar_verified,
            total_deals=buyer.total_deals,
            avg_rating=buyer.avg_rating,
            rating_count=buyer.rating_count,
            has_location_profile=True,
        )

    return deal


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


@router.post("", response_model=DealOut, status_code=status.HTTP_201_CREATED)
def lock_deal(
    payload: DealCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lock a deal from chat/offer, hold escrow, and deduct available listing stock."""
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
    avail_kg = get_available_qty_kg(listing)
    if payload.agreed_qty_kg > avail_kg:
        raise HTTPException(
            status_code=400,
            detail=f"agreed_qty_kg ({payload.agreed_qty_kg}) exceeds unreserved stock ({avail_kg} kg)",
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
        deal_status="locked",
        is_rated=False,
    )
    db.add(deal)

    remaining_qty = round(listing.quantity_kg - payload.agreed_qty_kg, 3)
    listing.quantity_kg = max(0.0, remaining_qty)
    if listing.quantity_kg <= 0:
        listing.status = "sold_out"

    system_msg = Message(
        chat_id=chat.id,
        sender_id=current_user.id,
        message_type="system",
        content=f"Deal locked: {deal.agreed_qty_kg:g} kg @ ₹{deal.agreed_price_per_kg:g}/kg (Escrow Held: ₹{total_amount:g})",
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
    """Direct deal completion shortcut releasing escrow and updating ledger totals."""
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
