from datetime import datetime, timedelta, timezone
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.db import get_db
from app.deps import get_current_user
from app.models.listing import Listing
from app.models.trade import Chat
from app.models.pooling import (
    AuditLog,
    FarmerLot,
    FarmerSettlement,
    PaymentTransaction,
    PoolActivityLog,
    PoolOffer,
    PoolOrder,
)
from app.models.user import User
from app.schemas.pooling import (
    BuyerMaterialChangeApprovalRequest,
    FarmerIncomingOfferOut,
    FarmerLotOut,
    FarmerOfferRespondRequest,
    LotDisputeOut,
    FarmerSettlementOut,
    PaymentTransactionOut,
    PoolActivityOut,
    PoolOfferOut,
    PoolOrderCreateRequest,
    PoolOrderDetailOut,
    PoolStrategy,
)
from app.services.ai_advisor import resolve_mandi_reference
from app.services.pool_lifecycle import (
    commit_reserved_stock,
    log_pool_activity,
    recalculate_pool_totals,
    release_offer_reservation,
    reserve_listing_stock_or_raise,
    sweep_pool_timeouts,
    trigger_automatic_replacement,
)
from app.services.pool_matcher import (
    canonicalize_crop,
    compute_pool_combinations,
    diagnose_pool_matching_gaps,
    normalize_price_to_per_kg,
    normalize_weight_to_kg,
)
from app.services.settlement_engine import sync_lot_settlement_record


router = APIRouter(prefix="/api/pools", tags=["pooling"])


def _serialize_offer(offer: PoolOffer) -> PoolOfferOut:
    return PoolOfferOut(
        id=offer.id,
        pool_order_id=offer.pool_order_id,
        listing_id=offer.listing_id,
        farmer_id=offer.farmer_id,
        farmer_name=offer.farmer.name if offer.farmer else None,
        farmer_district=offer.farmer.district if offer.farmer else None,
        is_aadhaar_verified=bool(offer.farmer.is_aadhaar_verified) if offer.farmer else False,
        trust_score=offer.farmer.trust_score if offer.farmer else 50,
        quality_grade=offer.listing.quality_grade if offer.listing else "A",
        requested_qty_kg=offer.requested_qty_kg,
        offered_price_per_kg=offer.offered_price_per_kg,
        accepted_qty_kg=offer.accepted_qty_kg,
        farmer_counter_price_per_kg=offer.farmer_counter_price_per_kg,
        distance_km=offer.distance_km,
        is_replacement=offer.is_replacement,
        replaces_offer_id=offer.replaces_offer_id,
        material_change_flag=offer.material_change_flag,
        material_change_reason=offer.material_change_reason,
        buyer_approved_change=offer.buyer_approved_change,
        status=offer.status,
        response_deadline=offer.response_deadline,
        farmer_note=offer.farmer_note,
        responded_at=offer.responded_at,
    )


def serialize_lot(lot: FarmerLot) -> FarmerLotOut:
    try:
        photos = json.loads(lot.evidence_photos_json or "[]")
        if not isinstance(photos, list):
            photos = []
    except Exception:
        photos = []

    return FarmerLotOut(
        id=lot.id,
        pool_order_id=lot.pool_order_id,
        pool_offer_id=lot.pool_offer_id,
        buyer_id=lot.buyer_id,
        farmer_id=lot.farmer_id,
        farmer_name=lot.farmer.name if lot.farmer else None,
        buyer_name=lot.buyer.name if lot.buyer else None,
        is_aadhaar_verified=bool(lot.farmer.is_aadhaar_verified) if lot.farmer else False,
        listing_id=lot.listing_id,
        crop_name=lot.crop_name,
        agreed_qty_kg=lot.agreed_qty_kg,
        agreed_price_per_kg=lot.agreed_price_per_kg,
        agreed_grade=lot.agreed_grade,
        delivery_deadline=lot.delivery_deadline,
        delivery_status=lot.delivery_status,
        delivered_qty_kg=lot.delivered_qty_kg,
        weighment_slip_no=lot.weighment_slip_no,
        weighment_details=lot.weighment_details,
        delivered_at=lot.delivered_at,
        evidence_photos=photos,
        buyer_acknowledged=lot.buyer_acknowledged,
        quality_status=lot.quality_status,
        accepted_qty_kg=lot.accepted_qty_kg,
        rejected_qty_kg=lot.rejected_qty_kg,
        rejection_reason=lot.rejection_reason,
        inspection_notes=lot.inspection_notes,
        settlement_status=lot.settlement_status,
        is_replacement_lot=lot.is_replacement_lot,
        replaces_lot_id=lot.replaces_lot_id,
        dispute=LotDisputeOut.model_validate(lot.dispute) if lot.dispute else None,
        settlement=FarmerSettlementOut.model_validate(lot.settlement) if lot.settlement else None,
    )


def build_pool_detail_out(pool: PoolOrder, db: Session, include_combinations: bool = True) -> PoolOrderDetailOut:
    offers = (
        db.query(PoolOffer)
        .options(joinedload(PoolOffer.farmer), joinedload(PoolOffer.listing))
        .filter(PoolOffer.pool_order_id == pool.id)
        .order_by(PoolOffer.created_at.asc())
        .all()
    )
    lots = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.pool_order_id == pool.id)
        .order_by(FarmerLot.created_at.asc())
        .all()
    )
    payment = (
        db.query(PaymentTransaction)
        .filter(PaymentTransaction.pool_order_id == pool.id)
        .order_by(PaymentTransaction.created_at.desc())
        .first()
    )
    activities = (
        db.query(PoolActivityLog)
        .filter(PoolActivityLog.pool_order_id == pool.id)
        .order_by(PoolActivityLog.created_at.desc())
        .all()
    )

    combos = []
    diagnostics_msg: Optional[str] = None
    if include_combinations and pool.status in {"matching", "collecting_consent", "awaiting_buyer_approval"}:
        combos = compute_pool_combinations(
            db=db,
            buyer_id=pool.buyer_id,
            crop_name=pool.crop_name,
            required_qty_kg=pool.required_qty_kg,
            required_grade=pool.required_grade,
            max_price_per_kg=pool.max_price_per_kg,
            delivery_lat=pool.delivery_lat,
            delivery_lng=pool.delivery_lng,
            delivery_district=pool.delivery_district,
            delivery_state=pool.delivery_state,
            max_distance_km=pool.max_distance_km,
            required_delivery_date=pool.required_delivery_date,
        )
        if not any(c["allocations"] for c in combos):
            diagnostics_msg = diagnose_pool_matching_gaps(
                db=db,
                buyer_id=pool.buyer_id,
                crop_name=pool.crop_name,
                required_grade=pool.required_grade,
                max_price_per_kg=pool.max_price_per_kg,
                delivery_lat=pool.delivery_lat,
                delivery_lng=pool.delivery_lng,
                delivery_district=pool.delivery_district,
                delivery_state=pool.delivery_state,
                max_distance_km=pool.max_distance_km,
                required_delivery_date=pool.required_delivery_date,
            )

    active_offers = [o for o in offers if o.status in {"accepted", "partial_accepted"}]
    participating_farmers = len({o.farmer_id for o in active_offers}) or len({l.farmer_id for l in lots})
    remaining = max(0.0, round(pool.required_qty_kg - pool.secured_qty_kg, 3))
    lead_agg_name = pool.lead_aggregator.name if getattr(pool, "lead_aggregator", None) else None

    return PoolOrderDetailOut(
        id=pool.id,
        buyer_id=pool.buyer_id,
        buyer_name=pool.buyer.name if pool.buyer else None,
        crop_name=pool.crop_name,
        category=pool.category,
        required_qty_kg=pool.required_qty_kg,
        original_qty=pool.original_qty,
        original_unit=pool.original_unit,
        max_price_per_kg=pool.max_price_per_kg,
        required_grade=pool.required_grade,
        delivery_address=pool.delivery_address,
        delivery_district=pool.delivery_district,
        delivery_state=pool.delivery_state,
        max_distance_km=pool.max_distance_km,
        required_delivery_date=pool.required_delivery_date,
        specifications=pool.specifications,
        strategy=pool.strategy,
        negotiation_enabled=pool.negotiation_enabled,
        lead_aggregator_id=getattr(pool, "lead_aggregator_id", None),
        lead_aggregator_name=lead_agg_name,
        secured_qty_kg=pool.secured_qty_kg,
        remaining_qty_kg=remaining,
        participating_farmers_count=participating_farmers,
        weighted_avg_price_per_kg=pool.weighted_avg_price_per_kg,
        estimated_transport_cost=pool.estimated_transport_cost,
        handling_charges=pool.handling_charges,
        estimated_spoilage_loss=float(getattr(pool, "estimated_spoilage_loss", 0.0) or 0.0),
        split_penalty_amount=float(getattr(pool, "split_penalty_amount", 0.0) or 0.0),
        platform_fee=pool.platform_fee,
        total_estimated_landed_cost=pool.total_estimated_landed_cost,
        status=pool.status,
        needs_buyer_decision=pool.needs_buyer_decision,
        decision_reason=pool.decision_reason,
        diagnostics=diagnostics_msg,
        expires_at=pool.expires_at,
        created_at=pool.created_at,
        combinations=combos,
        offers=[_serialize_offer(o) for o in offers],
        lots=[serialize_lot(l) for l in lots],
        payment=PaymentTransactionOut.model_validate(payment) if payment else None,
        activities=[PoolActivityOut.model_validate(a) for a in activities],
    )


@router.post("", response_model=PoolOrderDetailOut, status_code=status.HTTP_201_CREATED)
def create_pool_order(
    payload: PoolOrderCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a buyer Smart Supply Pooling request and optionally dispatch consent offers."""
    req_qty_kg = normalize_weight_to_kg(payload.required_qty, payload.unit)
    max_price_kg = normalize_price_to_per_kg(payload.max_price, payload.price_unit)
    cat, _, _ = resolve_mandi_reference(payload.crop_name, db=db)

    lead_agg_id = payload.lead_aggregator_id
    if not lead_agg_id:
        local_fpo = (
            db.query(User)
            .filter(
                User.is_active.is_(True),
                User.role.in_(["fpo", "trader"]),
            )
            .order_by(User.trust_score.desc())
            .first()
        )
        if local_fpo:
            lead_agg_id = local_fpo.id

    now = datetime.now(timezone.utc)
    pool = PoolOrder(
        buyer_id=current_user.id,
        crop_name=payload.crop_name.strip(),
        canonical_crop_key=canonicalize_crop(payload.crop_name),
        category=payload.category or cat,
        required_qty_kg=req_qty_kg,
        original_qty=payload.required_qty,
        original_unit=payload.unit,
        max_price_per_kg=max_price_kg,
        required_grade=payload.required_grade,
        delivery_address=payload.delivery_address.strip(),
        delivery_district=payload.delivery_district.strip(),
        delivery_state=payload.delivery_state.strip(),
        delivery_lat=payload.delivery_lat if payload.delivery_lat is not None else current_user.latitude,
        delivery_lng=payload.delivery_lng if payload.delivery_lng is not None else current_user.longitude,
        max_distance_km=payload.max_distance_km,
        required_delivery_date=payload.required_delivery_date.strip(),
        specifications=payload.specifications.strip() if payload.specifications else None,
        strategy=payload.strategy,
        negotiation_enabled=payload.negotiation_enabled,
        lead_aggregator_id=lead_agg_id,
        status="matching",
        expires_at=now + timedelta(hours=24),
    )
    db.add(pool)
    db.flush()

    combos = compute_pool_combinations(
        db=db,
        buyer_id=current_user.id,
        crop_name=pool.crop_name,
        required_qty_kg=pool.required_qty_kg,
        required_grade=pool.required_grade,
        max_price_per_kg=pool.max_price_per_kg,
        delivery_lat=pool.delivery_lat,
        delivery_lng=pool.delivery_lng,
        delivery_district=pool.delivery_district,
        delivery_state=pool.delivery_state,
        max_distance_km=pool.max_distance_km,
        required_delivery_date=pool.required_delivery_date,
    )

    chosen = next((c for c in combos if c["strategy"] == payload.strategy), combos[0])
    if payload.auto_send_offers and chosen["allocations"]:
        deadline = now + timedelta(minutes=payload.offer_timeout_minutes)
        for alloc in chosen["allocations"]:
            db.add(
                PoolOffer(
                    pool_order_id=pool.id,
                    listing_id=alloc["listing_id"],
                    farmer_id=alloc["farmer_id"],
                    requested_qty_kg=alloc["allocated_qty_kg"],
                    offered_price_per_kg=alloc["unit_price_per_kg"],
                    distance_km=alloc["distance_km"],
                    status="pending",
                    response_deadline=deadline,
                )
            )
        pool.status = "collecting_consent"
        log_pool_activity(
            db,
            pool.id,
            "offers_dispatched",
            f"Sent consent offers to {len(chosen['allocations'])} matched farmer(s) ({chosen['label']}).",
            audience="both",
        )
    else:
        log_pool_activity(
            db,
            pool.id,
            "pool_created",
            "Smart pooling request created; select a matching combination to send farmer offers.",
            audience="buyer",
        )

    db.commit()
    db.refresh(pool)
    return build_pool_detail_out(pool, db)


@router.get("/my", response_model=List[PoolOrderDetailOut])
def list_my_pool_orders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List buyer's pooled orders with live timeout sweeps."""
    pools = (
        db.query(PoolOrder)
        .options(joinedload(PoolOrder.buyer), joinedload(PoolOrder.lead_aggregator))
        .filter(PoolOrder.buyer_id == current_user.id)
        .order_by(PoolOrder.created_at.desc())
        .all()
    )
    for pool in pools:
        sweep_pool_timeouts(pool, db)
    return [build_pool_detail_out(p, db, include_combinations=False) for p in pools]


@router.get("/farmer-offers", response_model=List[FarmerIncomingOfferOut])
def list_farmer_incoming_offers(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List incoming consent offers for the authenticated farmer."""
    offers = (
        db.query(PoolOffer)
        .options(
            joinedload(PoolOffer.pool_order).joinedload(PoolOrder.buyer),
            joinedload(PoolOffer.farmer),
            joinedload(PoolOffer.listing),
        )
        .filter(PoolOffer.farmer_id == current_user.id)
        .order_by(PoolOffer.created_at.desc())
        .all()
    )

    swept_pools = set()
    for off in offers:
        if off.pool_order and off.pool_order_id not in swept_pools:
            sweep_pool_timeouts(off.pool_order, db)
            swept_pools.add(off.pool_order_id)

    offers = (
        db.query(PoolOffer)
        .options(
            joinedload(PoolOffer.pool_order).joinedload(PoolOrder.buyer),
            joinedload(PoolOffer.farmer),
            joinedload(PoolOffer.listing),
        )
        .filter(PoolOffer.farmer_id == current_user.id)
        .order_by(PoolOffer.created_at.desc())
        .all()
    )

    out: List[FarmerIncomingOfferOut] = []
    for off in offers:
        base = _serialize_offer(off).model_dump()
        p = off.pool_order
        out.append(
            FarmerIncomingOfferOut(
                **base,
                crop_name=p.crop_name,
                required_grade=p.required_grade,
                delivery_district=p.delivery_district,
                delivery_state=p.delivery_state,
                required_delivery_date=p.required_delivery_date,
                negotiation_enabled=p.negotiation_enabled,
                buyer_name=p.buyer.name if p.buyer else "Buyer",
                buyer_order_ref=p.id[:8].upper(),
            )
        )
    return out


@router.get("/{pool_id}", response_model=PoolOrderDetailOut)
def get_pool_order_detail(
    pool_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return live pooled order tracker for buyer, participating farmer, or admin."""
    pool = (
        db.query(PoolOrder)
        .options(joinedload(PoolOrder.buyer), joinedload(PoolOrder.lead_aggregator))
        .filter(PoolOrder.id == pool_id)
        .first()
    )
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")

    is_participating_farmer = (
        db.query(PoolOffer)
        .filter(PoolOffer.pool_order_id == pool_id, PoolOffer.farmer_id == current_user.id)
        .first()
        is not None
    )
    if current_user.role != "admin" and current_user.id != pool.buyer_id and not is_participating_farmer:
        raise HTTPException(status_code=403, detail="Not authorized to view this pooled order")

    sweep_pool_timeouts(pool, db)
    db.refresh(pool)
    return build_pool_detail_out(pool, db)


@router.post("/{pool_id}/send-offers", response_model=PoolOrderDetailOut)
def dispatch_strategy_offers(
    pool_id: str,
    strategy: PoolStrategy = Query(default="lowest_cost"),
    offer_timeout_minutes: int = Query(default=720, ge=1, le=2880),
    max_price_per_kg: Optional[float] = Query(default=None, gt=0),
    max_distance_km: Optional[float] = Query(default=None, gt=0, le=2500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Send consent offers to farmers from a chosen combination strategy (supports relaxing price/distance)."""
    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if pool.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can send offers")
    if pool.status not in {"matching", "collecting_consent", "awaiting_buyer_approval"}:
        raise HTTPException(status_code=400, detail=f"Cannot dispatch offers in status {pool.status}")

    if max_price_per_kg is not None:
        pool.max_price_per_kg = round(max_price_per_kg, 2)
    if max_distance_km is not None:
        pool.max_distance_km = round(max_distance_km, 1)

    recalculate_pool_totals(pool, db)
    existing_offers = db.query(PoolOffer).filter(PoolOffer.pool_order_id == pool.id).all()
    pending_qty = sum(o.requested_qty_kg for o in existing_offers if o.status == "pending")
    remaining = max(0.0, round(pool.required_qty_kg - pool.secured_qty_kg - pending_qty, 3))
    if remaining <= 0:
        raise HTTPException(
            status_code=400,
            detail="Full required quantity is already secured or awaiting pending farmer offers",
        )

    excluded_listings = {
        o.listing_id
        for o in existing_offers
        if o.status in {"pending", "partial_accepted", "rejected", "expired", "withdrawn"}
    }
    excluded_farmers = {
        o.farmer_id
        for o in existing_offers
        if o.status in {"rejected", "expired", "withdrawn"}
    }

    combos = compute_pool_combinations(
        db=db,
        buyer_id=pool.buyer_id,
        crop_name=pool.crop_name,
        required_qty_kg=remaining,
        required_grade=pool.required_grade,
        max_price_per_kg=pool.max_price_per_kg,
        delivery_lat=pool.delivery_lat,
        delivery_lng=pool.delivery_lng,
        delivery_district=pool.delivery_district,
        delivery_state=pool.delivery_state,
        max_distance_km=pool.max_distance_km,
        required_delivery_date=pool.required_delivery_date,
        excluded_listing_ids=excluded_listings,
        excluded_farmer_ids=excluded_farmers,
    )
    chosen = next((c for c in combos if c["strategy"] == strategy), combos[0])
    if not chosen["allocations"]:
        diag = diagnose_pool_matching_gaps(
            db=db,
            buyer_id=pool.buyer_id,
            crop_name=pool.crop_name,
            required_grade=pool.required_grade,
            max_price_per_kg=pool.max_price_per_kg,
            delivery_lat=pool.delivery_lat,
            delivery_lng=pool.delivery_lng,
            delivery_district=pool.delivery_district,
            delivery_state=pool.delivery_state,
            max_distance_km=pool.max_distance_km,
            required_delivery_date=pool.required_delivery_date,
        )
        raise HTTPException(
            status_code=400,
            detail=diag or "No eligible matching farmers available for remaining quantity",
        )

    pool.strategy = strategy
    deadline = datetime.now(timezone.utc) + timedelta(minutes=offer_timeout_minutes)
    for alloc in chosen["allocations"]:
        db.add(
            PoolOffer(
                pool_order_id=pool.id,
                listing_id=alloc["listing_id"],
                farmer_id=alloc["farmer_id"],
                requested_qty_kg=alloc["allocated_qty_kg"],
                offered_price_per_kg=alloc["unit_price_per_kg"],
                distance_km=alloc["distance_km"],
                status="pending",
                response_deadline=deadline,
            )
        )
    pool.status = "collecting_consent"
    log_pool_activity(
        db,
        pool.id,
        "offers_dispatched",
        f"Sent offers to {len(chosen['allocations'])} farmer(s) using {chosen['label']}.",
        audience="both",
    )
    db.commit()
    return build_pool_detail_out(pool, db)


@router.post("/{pool_id}/check-timeouts", response_model=PoolOrderDetailOut)
def check_pool_timeouts(
    pool_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Manually trigger timeout sweep & automatic replacement check."""
    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if current_user.role != "admin" and current_user.id != pool.buyer_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    sweep_pool_timeouts(pool, db)
    db.refresh(pool)
    return build_pool_detail_out(pool, db)


@router.post("/offers/{offer_id}/respond", response_model=PoolOfferOut)
def respond_to_pool_offer(
    offer_id: str,
    payload: FarmerOfferRespondRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Farmer accepts, rejects, partially accepts, negotiates, or withdraws consent."""
    offer = (
        db.query(PoolOffer)
        .options(joinedload(PoolOffer.pool_order), joinedload(PoolOffer.listing), joinedload(PoolOffer.farmer))
        .filter(PoolOffer.id == offer_id)
        .first()
    )
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")
    if offer.farmer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the invited farmer can respond to this offer")

    pool = offer.pool_order
    sweep_pool_timeouts(pool, db)
    db.refresh(offer)
    db.refresh(pool)

    if pool.status in {"confirmed", "payment_authorized", "in_fulfilment", "completed", "cancelled", "expired"}:
        raise HTTPException(status_code=400, detail=f"Pool order is already {pool.status}")

    now = datetime.now(timezone.utc)
    if payload.action == "withdraw":
        if offer.status not in {"accepted", "partial_accepted"}:
            raise HTTPException(status_code=400, detail="Only accepted offers can be withdrawn before dispatch")
        shortfall = offer.accepted_qty_kg
        release_offer_reservation(offer, db)
        offer.status = "withdrawn"
        offer.farmer_note = payload.note or "Farmer withdrew before confirmation/dispatch"
        offer.responded_at = now
        replacements = trigger_automatic_replacement(pool, db, shortfall_kg=shortfall, failed_offer=offer)
        if replacements == 0:
            log_pool_activity(
                db,
                pool.id,
                "farmer_withdrew",
                f"A farmer withdrew {shortfall:g} kg; no immediate backup available.",
                audience="buyer",
            )
        recalculate_pool_totals(pool, db)
        db.commit()
        db.refresh(offer)
        return _serialize_offer(offer)

    if offer.status != "pending":
        raise HTTPException(status_code=400, detail=f"Offer already {offer.status}")

    listing = offer.listing
    if payload.action == "reject":
        offer.status = "rejected"
        offer.farmer_note = payload.note
        offer.responded_at = now
        # Do NOT spam buyer on individual rejection if replacement succeeds automatically
        replacements = trigger_automatic_replacement(
            pool, db, shortfall_kg=offer.requested_qty_kg, failed_offer=offer
        )
        if replacements == 0:
            log_pool_activity(
                db,
                pool.id,
                "shortfall_alert",
                f"Could not find replacement for {offer.requested_qty_kg:g} kg.",
                audience="buyer",
            )
        recalculate_pool_totals(pool, db)
        db.commit()
        db.refresh(offer)
        return _serialize_offer(offer)

    if payload.action == "accept":
        reserve_listing_stock_or_raise(
            listing,
            offer.requested_qty_kg,
            db=db,
            pool_order_id=pool.id,
            pool_offer_id=offer.id,
        )
        offer.accepted_qty_kg = offer.requested_qty_kg
        offer.status = "accepted"
        offer.farmer_note = payload.note
        offer.responded_at = now
        log_pool_activity(
            db,
            pool.id,
            "offer_accepted",
            f"Farmer confirmed {offer.accepted_qty_kg:g} kg @ ₹{offer.offered_price_per_kg:g}/kg.",
            audience="buyer",
        )
        db.flush()
        recalculate_pool_totals(pool, db)
        pending_qty = sum(
            o.requested_qty_kg
            for o in db.query(PoolOffer).filter(
                PoolOffer.pool_order_id == pool.id,
                PoolOffer.status == "pending",
            ).all()
        )
        uncovered_gap = round(pool.required_qty_kg - pool.secured_qty_kg - pending_qty, 3)
        if uncovered_gap > 0:
            trigger_automatic_replacement(pool, db, shortfall_kg=uncovered_gap, failed_offer=None)
    elif payload.action == "partial":
        qty = payload.accepted_qty_kg
        if qty is None or qty <= 0 or qty >= offer.requested_qty_kg:
            raise HTTPException(
                status_code=400,
                detail="accepted_qty_kg must be greater than 0 and less than requested_qty_kg for partial acceptance",
            )
        reserve_listing_stock_or_raise(
            listing,
            qty,
            db=db,
            pool_order_id=pool.id,
            pool_offer_id=offer.id,
        )
        offer.accepted_qty_kg = round(qty, 3)
        offer.status = "partial_accepted"
        offer.farmer_note = payload.note
        offer.responded_at = now
        shortfall = round(offer.requested_qty_kg - qty, 3)
        log_pool_activity(
            db,
            pool.id,
            "partial_accepted",
            f"Farmer accepted {qty:g} kg (partial). Searching replacement for remaining {shortfall:g} kg.",
            audience="buyer",
        )
        trigger_automatic_replacement(pool, db, shortfall_kg=shortfall, failed_offer=None)
    elif payload.action == "negotiate":
        if not pool.negotiation_enabled:
            raise HTTPException(status_code=400, detail="Price negotiation is disabled for this pool order")
        counter_price = payload.counter_price_per_kg
        if counter_price is None:
            raise HTTPException(status_code=400, detail="counter_price_per_kg is required for negotiation")
        qty = payload.accepted_qty_kg or offer.requested_qty_kg
        if qty > offer.requested_qty_kg:
            raise HTTPException(status_code=400, detail="accepted_qty_kg cannot exceed requested_qty_kg")
        reserve_listing_stock_or_raise(
            listing,
            qty,
            db=db,
            pool_order_id=pool.id,
            pool_offer_id=offer.id,
        )
        offer.accepted_qty_kg = round(qty, 3)
        offer.farmer_counter_price_per_kg = round(counter_price, 2)
        offer.status = "partial_accepted" if qty < offer.requested_qty_kg else "accepted"
        offer.farmer_note = payload.note
        offer.responded_at = now
        if counter_price > pool.max_price_per_kg:
            offer.material_change_flag = True
            offer.material_change_reason = (
                f"Farmer proposed ₹{counter_price:g}/kg (above buyer ceiling ₹{pool.max_price_per_kg:g}/kg)."
            )
            offer.buyer_approved_change = False
        if qty < offer.requested_qty_kg:
            trigger_automatic_replacement(
                pool, db, shortfall_kg=round(offer.requested_qty_kg - qty, 3), failed_offer=None
            )
        log_pool_activity(
            db,
            pool.id,
            "farmer_negotiated",
            f"Farmer offered {qty:g} kg @ ₹{counter_price:g}/kg.",
            audience="buyer",
        )

    recalculate_pool_totals(pool, db)
    if pool.status == "ready_for_confirmation":
        log_pool_activity(
            db,
            pool.id,
            "pool_complete",
            f"Full {pool.required_qty_kg:g} kg secured! Review farmer breakdown to confirm.",
            audience="buyer",
        )
    db.commit()
    db.refresh(offer)
    return _serialize_offer(offer)


@router.post("/offers/{offer_id}/chat")
def open_pool_offer_chat(
    offer_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Open or create a direct buyer-seller chat room for an accepted pool offer."""
    offer = (
        db.query(PoolOffer)
        .options(joinedload(PoolOffer.pool_order))
        .filter(PoolOffer.id == offer_id)
        .first()
    )
    if not offer or not offer.pool_order:
        raise HTTPException(status_code=404, detail="Pool offer not found")
    pool = offer.pool_order
    if current_user.id not in {pool.buyer_id, offer.farmer_id}:
        raise HTTPException(status_code=403, detail="Not authorized to chat on this pool offer")
    if offer.status not in {"accepted", "partial_accepted"}:
        raise HTTPException(status_code=400, detail="Chat unlocks once the seller accepts the pool offer")

    existing = (
        db.query(Chat)
        .filter(
            Chat.listing_id == offer.listing_id,
            Chat.buyer_id == pool.buyer_id,
            Chat.seller_id == offer.farmer_id,
        )
        .first()
    )
    if existing:
        return {"chat_id": existing.id}

    chat = Chat(
        listing_id=offer.listing_id,
        buyer_id=pool.buyer_id,
        seller_id=offer.farmer_id,
    )
    db.add(chat)
    db.commit()
    db.refresh(chat)
    return {"chat_id": chat.id}


@router.post("/{pool_id}/approve-change", response_model=PoolOrderDetailOut)
def approve_or_reject_material_change(
    pool_id: str,
    payload: BuyerMaterialChangeApprovalRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Buyer explicitly approves or rejects a replacement/negotiated material term change."""
    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if pool.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can approve material changes")

    offer = db.query(PoolOffer).filter(
        PoolOffer.id == payload.offer_id, PoolOffer.pool_order_id == pool_id
    ).first()
    if not offer:
        raise HTTPException(status_code=404, detail="Offer not found")

    if payload.approve:
        offer.buyer_approved_change = True
        log_pool_activity(
            db,
            pool.id,
            "material_change_approved",
            "Buyer approved revised replacement/negotiated offer terms.",
            audience="both",
        )
    else:
        shortfall = offer.accepted_qty_kg or offer.requested_qty_kg
        release_offer_reservation(offer, db)
        offer.status = "rejected"
        offer.buyer_approved_change = False
        log_pool_activity(
            db,
            pool.id,
            "material_change_rejected",
            "Buyer declined revised offer terms; searching alternative farmer.",
            audience="both",
        )
        trigger_automatic_replacement(pool, db, shortfall_kg=shortfall, failed_offer=offer)

    recalculate_pool_totals(pool, db)
    db.commit()
    return build_pool_detail_out(pool, db)


@router.post("/{pool_id}/confirm", response_model=PoolOrderDetailOut)
def confirm_pooled_order(
    pool_id: str,
    accept_partial: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Confirm pooled order and create 1 independent FarmerLot + FarmerSettlement per accepted farmer."""
    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if pool.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can confirm this pooled order")

    sweep_pool_timeouts(pool, db)
    recalculate_pool_totals(pool, db)

    if pool.status in {"confirmed", "payment_authorized", "in_fulfilment", "completed"}:
        raise HTTPException(status_code=400, detail="Pool order is already confirmed")
    if pool.status in {"cancelled", "expired"}:
        raise HTTPException(status_code=400, detail=f"Cannot confirm {pool.status} pool order")

    offers = (
        db.query(PoolOffer)
        .options(joinedload(PoolOffer.listing))
        .filter(
            PoolOffer.pool_order_id == pool.id,
            PoolOffer.status.in_(["accepted", "partial_accepted"]),
        )
        .all()
    )
    if not offers:
        raise HTTPException(status_code=400, detail="No accepted farmer offers to confirm")

    unapproved = [o for o in offers if o.material_change_flag and not o.buyer_approved_change]
    if unapproved:
        raise HTTPException(
            status_code=400,
            detail="Approve or reject pending material term changes before confirming",
        )

    if pool.secured_qty_kg < pool.required_qty_kg:
        if not accept_partial or pool.secured_qty_kg <= 0:
            raise HTTPException(
                status_code=400,
                detail=f"Full quantity not secured yet ({pool.secured_qty_kg:g}/{pool.required_qty_kg:g} kg)",
            )
        pool.required_qty_kg = pool.secured_qty_kg

    # Cancel any remaining unaccepted pending offers
    pending_offers = (
        db.query(PoolOffer)
        .filter(PoolOffer.pool_order_id == pool.id, PoolOffer.status == "pending")
        .all()
    )
    for po in pending_offers:
        po.status = "cancelled"

    for off in offers:
        if off.listing:
            commit_reserved_stock(off.listing, off.accepted_qty_kg, db=db, pool_offer_id=off.id)
        agreed_price = off.farmer_counter_price_per_kg or off.offered_price_per_kg
        lot = FarmerLot(
            pool_order_id=pool.id,
            pool_offer_id=off.id,
            buyer_id=pool.buyer_id,
            farmer_id=off.farmer_id,
            listing_id=off.listing_id,
            crop_name=pool.crop_name,
            agreed_qty_kg=off.accepted_qty_kg,
            agreed_price_per_kg=agreed_price,
            agreed_grade=off.listing.quality_grade if off.listing else pool.required_grade,
            delivery_deadline=pool.required_delivery_date,
            delivery_status="order_accepted",
            quality_status="pending",
            settlement_status="pending_delivery",
            is_replacement_lot=off.is_replacement,
        )
        db.add(lot)
        db.flush()
        sync_lot_settlement_record(lot, db)

    pool.status = "confirmed"
    pool.needs_buyer_decision = False
    pool.decision_reason = None
    log_pool_activity(
        db,
        pool.id,
        "pool_confirmed",
        f"Buyer confirmed pooled order with {len(offers)} independent farmer lot(s). Proceed to payment.",
        audience="both",
    )
    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_role=current_user.role,
            action="pool_order_confirmed",
            entity_type="pool_order",
            entity_id=pool.id,
            details_json=json.dumps({"lots_created": len(offers), "secured_qty_kg": pool.secured_qty_kg}),
        )
    )
    db.commit()
    return build_pool_detail_out(pool, db, include_combinations=False)


@router.post("/{pool_id}/cancel", response_model=PoolOrderDetailOut)
def cancel_pooled_order(
    pool_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Cancel a pooled order prior to fulfilment and release all temporary stock reservations."""
    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if pool.buyer_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Not authorized to cancel this pool order")
    if pool.status in {"in_fulfilment", "completed", "cancelled", "expired"}:
        raise HTTPException(status_code=400, detail=f"Cannot cancel order in status {pool.status}")

    offers = db.query(PoolOffer).filter(PoolOffer.pool_order_id == pool.id).all()
    for off in offers:
        if off.status in {"accepted", "partial_accepted"}:
            release_offer_reservation(off, db)
        if off.status in {"pending", "accepted", "partial_accepted"}:
            off.status = "cancelled"

    pool.status = "cancelled"
    pool.secured_qty_kg = 0.0
    log_pool_activity(
        db,
        pool.id,
        "pool_cancelled",
        "Pooled order cancelled and all temporary farmer stock reservations released.",
        audience="both",
    )
    db.commit()
    return build_pool_detail_out(pool, db, include_combinations=False)
