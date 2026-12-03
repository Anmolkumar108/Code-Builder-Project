from datetime import datetime, timedelta, timezone
from typing import Optional, Set

from fastapi import HTTPException
from sqlalchemy import update
from sqlalchemy.orm import Session, object_session

from app.models.listing import Listing
from app.models.pooling import PoolActivityLog, PoolOffer, PoolOrder, StockReservation
from app.services.pool_matcher import (
    _estimate_farmer_transport_cost,
    compute_pool_combinations,
    estimate_spoilage_loss,
    get_available_qty_kg,
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def log_pool_activity(
    db: Session,
    pool_order_id: str,
    event_type: str,
    message: str,
    audience: str = "buyer",
) -> None:
    db.add(
        PoolActivityLog(
            pool_order_id=pool_order_id,
            audience=audience,
            event_type=event_type,
            message=message,
        )
    )


def release_offer_reservation(
    offer: PoolOffer,
    db: Session,
    new_status: Optional[str] = None,
) -> None:
    """Release temporary stock reservation held by an offer and sync StockReservation ledger."""
    if offer.accepted_qty_kg > 0:
        listing = db.query(Listing).filter(Listing.id == offer.listing_id).first()
        if listing:
            listing.reserved_qty_kg = max(
                0.0, round((listing.reserved_qty_kg or 0.0) - offer.accepted_qty_kg, 3)
            )
        offer.accepted_qty_kg = 0.0
    db.query(StockReservation).filter(
        StockReservation.pool_offer_id == offer.id,
        StockReservation.status == "reserved",
    ).update({"status": "released", "updated_at": datetime.now(timezone.utc)})
    if new_status:
        offer.status = new_status


def recalculate_pool_totals(pool: PoolOrder, db: Session) -> None:
    """Recompute secured qty, weighted avg price, transport, and pool status from active consents."""
    db.flush()
    offers = db.query(PoolOffer).filter(PoolOffer.pool_order_id == pool.id).all()
    accepted_offers = [
        o for o in offers if o.status in {"accepted", "partial_accepted"} and o.accepted_qty_kg > 0
    ]
    pending_offers = [o for o in offers if o.status == "pending"]
    unapproved_changes = [o for o in accepted_offers if o.material_change_flag and not o.buyer_approved_change]

    secured = round(sum(o.accepted_qty_kg for o in accepted_offers), 3)
    produce_sum = sum(
        o.accepted_qty_kg * (o.farmer_counter_price_per_kg or o.offered_price_per_kg)
        for o in accepted_offers
    )
    transport_sum = sum(
        _estimate_farmer_transport_cost(o.distance_km or 15.0, o.accepted_qty_kg)
        for o in accepted_offers
    )
    handling = round(secured * 0.5, 2) if secured > 0 else 0.0
    spoilage = round(
        sum(
            estimate_spoilage_loss(
                o.accepted_qty_kg * (o.farmer_counter_price_per_kg or o.offered_price_per_kg),
                pool.category,
                o.distance_km or 15.0,
            )
            for o in accepted_offers
        ),
        2,
    )
    split_penalty = round(max(0, len(accepted_offers) - 1) * 45.0, 2) if secured > 0 else 0.0
    platform_fee = round(produce_sum * 0.015, 2) if secured > 0 else 0.0

    pool.secured_qty_kg = secured
    pool.weighted_avg_price_per_kg = round(produce_sum / secured, 2) if secured > 0 else 0.0
    pool.estimated_transport_cost = round(transport_sum, 2)
    pool.handling_charges = handling
    pool.estimated_spoilage_loss = spoilage
    pool.split_penalty_amount = split_penalty
    pool.platform_fee = platform_fee
    pool.total_estimated_landed_cost = round(
        produce_sum + transport_sum + handling + spoilage + platform_fee + split_penalty, 2
    )
    pool.updated_at = datetime.now(timezone.utc)

    if pool.status in {"confirmed", "payment_authorized", "in_fulfilment", "partially_completed", "completed", "cancelled", "expired"}:
        return

    if unapproved_changes:
        pool.needs_buyer_decision = True
        pool.decision_reason = "Material term change (price/quantity/replacement) requires your approval."
        pool.status = "awaiting_buyer_approval"
    elif secured >= pool.required_qty_kg:
        pool.needs_buyer_decision = False
        pool.decision_reason = None
        pool.status = "ready_for_confirmation"
    elif pending_offers:
        pool.status = "collecting_consent"
    elif secured > 0:
        pool.needs_buyer_decision = True
        pool.decision_reason = (
            f"Only {secured:g} kg of {pool.required_qty_kg:g} kg could be secured from eligible farmers."
        )
        pool.status = "awaiting_buyer_approval"
    else:
        pool.needs_buyer_decision = True
        pool.decision_reason = "No eligible backup farmers could fulfil the remaining quantity."
        pool.status = "awaiting_buyer_approval"


def trigger_automatic_replacement(
    pool: PoolOrder,
    db: Session,
    shortfall_kg: float,
    failed_offer: Optional[PoolOffer] = None,
    timeout_minutes: int = 720,
    allow_when_confirmed: bool = False,
) -> int:
    """Automatically search and send replacement consent offers for remaining unfulfilled kg."""
    blocked_states = {"completed", "cancelled", "expired"}
    if not allow_when_confirmed:
        blocked_states.update({"confirmed", "payment_authorized", "in_fulfilment"})
    if shortfall_kg <= 0 or pool.status in blocked_states:
        return 0

    db.flush()
    existing_offers = db.query(PoolOffer).filter(PoolOffer.pool_order_id == pool.id).all()
    blocking_listing_statuses = {"rejected", "expired", "withdrawn", "pending", "partial_accepted"}
    blocking_farmer_statuses = {"rejected", "expired", "withdrawn"}
    excluded_listings: Set[str] = {
        o.listing_id for o in existing_offers if o.status in blocking_listing_statuses
    }
    excluded_farmers: Set[str] = {
        o.farmer_id for o in existing_offers if o.status in blocking_farmer_statuses
    }
    if failed_offer:
        excluded_listings.add(failed_offer.listing_id)
        if failed_offer.status in blocking_farmer_statuses:
            excluded_farmers.add(failed_offer.farmer_id)

    # First try matching strictly within buyer's original max_price_per_kg
    combos = compute_pool_combinations(
        db=db,
        buyer_id=pool.buyer_id,
        crop_name=pool.crop_name,
        required_qty_kg=shortfall_kg,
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
    chosen = next((c for c in combos if c["strategy"] == pool.strategy), combos[0])
    material_change = False
    material_reason: Optional[str] = None

    # If strict original ceiling cannot fill, search within +15% price tolerance and flag material change for buyer consent
    if chosen["fulfillable_qty_kg"] <= 0:
        combos_relaxed = compute_pool_combinations(
            db=db,
            buyer_id=pool.buyer_id,
            crop_name=pool.crop_name,
            required_qty_kg=shortfall_kg,
            required_grade=pool.required_grade,
            max_price_per_kg=round(pool.max_price_per_kg * 1.15, 2),
            delivery_lat=pool.delivery_lat,
            delivery_lng=pool.delivery_lng,
            delivery_district=pool.delivery_district,
            delivery_state=pool.delivery_state,
            max_distance_km=pool.max_distance_km,
            required_delivery_date=pool.required_delivery_date,
            excluded_listing_ids=excluded_listings,
            excluded_farmer_ids=excluded_farmers,
        )
        chosen = next((c for c in combos_relaxed if c["strategy"] == pool.strategy), combos_relaxed[0])
        if chosen["fulfillable_qty_kg"] > 0:
            material_change = True
            material_reason = "Replacement supplier price exceeds original ceiling; requires buyer approval."

    if not chosen["allocations"]:
        log_pool_activity(
            db,
            pool.id,
            "replacement_unavailable",
            f"Automatic replacement search found no additional farmer for remaining {shortfall_kg:g} kg.",
            audience="buyer",
        )
        return 0

    deadline = datetime.now(timezone.utc) + timedelta(minutes=timeout_minutes)
    created_count = 0
    for alloc in chosen["allocations"]:
        offer = PoolOffer(
            pool_order_id=pool.id,
            listing_id=alloc["listing_id"],
            farmer_id=alloc["farmer_id"],
            requested_qty_kg=alloc["allocated_qty_kg"],
            offered_price_per_kg=alloc["unit_price_per_kg"],
            distance_km=alloc["distance_km"],
            is_replacement=True,
            replaces_offer_id=failed_offer.id if failed_offer else None,
            material_change_flag=material_change,
            material_change_reason=material_reason,
            buyer_approved_change=not material_change,
            status="pending",
            response_deadline=deadline,
        )
        db.add(offer)
        created_count += 1

    log_pool_activity(
        db,
        pool.id,
        "replacement_triggered",
        f"Automatic replacement sent consent offers to {created_count} backup farmer(s) for {shortfall_kg:g} kg.",
        audience="both",
    )
    return created_count


def sweep_pool_timeouts(pool: PoolOrder, db: Session) -> None:
    """Expire timed-out offers, trigger replacements, or expire the master pool order."""
    now = datetime.now(timezone.utc)
    if pool.status in {"confirmed", "payment_authorized", "in_fulfilment", "partially_completed", "completed", "cancelled", "expired"}:
        return

    # Master order expiry check
    if now > _as_utc(pool.expires_at) and pool.status != "ready_for_confirmation":
        offers = db.query(PoolOffer).filter(PoolOffer.pool_order_id == pool.id).all()
        for off in offers:
            if off.status in {"accepted", "partial_accepted"}:
                release_offer_reservation(off, db)
                off.status = "expired"
            elif off.status == "pending":
                off.status = "expired"
        pool.status = "expired"
        pool.secured_qty_kg = 0.0
        pool.needs_buyer_decision = False
        pool.decision_reason = "Pool order expired before full quantity could be secured; temporary reservations released."
        log_pool_activity(db, pool.id, "pool_expired", pool.decision_reason, audience="both")
        db.commit()
        return

    offers = db.query(PoolOffer).filter(PoolOffer.pool_order_id == pool.id).all()
    expired_now = [o for o in offers if o.status == "pending" and now > _as_utc(o.response_deadline)]
    if not expired_now:
        return

    for off in expired_now:
        off.status = "expired"
        off.responded_at = now
        release_offer_reservation(off, db)

    # Calculate current unfulfilled kg across active + remaining pending offers
    active_committed = sum(
        o.accepted_qty_kg for o in offers if o.status in {"accepted", "partial_accepted"}
    )
    still_pending = sum(o.requested_qty_kg for o in offers if o.status == "pending")
    remaining_needed = round(pool.required_qty_kg - active_committed - still_pending, 3)

    for off in expired_now:
        if remaining_needed <= 0:
            break
        need = min(off.requested_qty_kg, remaining_needed)
        trigger_automatic_replacement(pool, db, shortfall_kg=need, failed_offer=off)
        remaining_needed = round(remaining_needed - need, 3)

    recalculate_pool_totals(pool, db)
    db.commit()


def reserve_listing_stock_or_raise(
    listing: Listing,
    qty_kg: float,
    db: Optional[Session] = None,
    pool_order_id: Optional[str] = None,
    pool_offer_id: Optional[str] = None,
    deal_id: Optional[str] = None,
    ttl_hours: int = 18,
) -> None:
    """Atomically reserve unallocated listing stock inside a single row-locked DB transaction."""
    if qty_kg <= 0:
        raise HTTPException(status_code=400, detail="Reservation quantity must be greater than 0")
    session = db or object_session(listing)
    if session is None:
        avail = get_available_qty_kg(listing)
        if qty_kg > avail:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient unreserved stock ({avail:g} kg available, requested {qty_kg:g} kg)",
            )
        listing.reserved_qty_kg = round((listing.reserved_qty_kg or 0.0) + qty_kg, 3)
        return

    # Lock listing row when running on row-lock dialects (PostgreSQL); SQLite serializes writes atomically via UPDATE
    dialect_name = session.bind.dialect.name if session.bind is not None else "sqlite"
    if dialect_name == "postgresql":
        session.query(Listing).filter(Listing.id == listing.id).with_for_update().first()

    stmt = (
        update(Listing)
        .where(
            Listing.id == listing.id,
            Listing.status == "active",
            (Listing.quantity_kg - Listing.reserved_qty_kg - Listing.committed_qty_kg) >= qty_kg,
        )
        .values(reserved_qty_kg=Listing.reserved_qty_kg + qty_kg)
    )
    result = session.execute(stmt)
    if result.rowcount != 1:
        session.refresh(listing)
        avail = get_available_qty_kg(listing)
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient unreserved stock ({avail:g} kg available, requested {qty_kg:g} kg)",
        )
    session.refresh(listing)

    clamped_ttl = max(1, min(24, int(ttl_hours)))
    session.add(
        StockReservation(
            listing_id=listing.id,
            pool_order_id=pool_order_id,
            pool_offer_id=pool_offer_id,
            deal_id=deal_id,
            qty_kg=round(qty_kg, 3),
            status="reserved",
            expires_at=datetime.now(timezone.utc) + timedelta(hours=clamped_ttl),
        )
    )


def commit_reserved_stock(
    listing: Listing,
    qty_kg: float,
    db: Session,
    pool_offer_id: Optional[str] = None,
    deal_id: Optional[str] = None,
) -> None:
    """Move confirmed quantity from reserved_qty_kg to committed_qty_kg inside one transaction."""
    if qty_kg <= 0:
        return
    listing.reserved_qty_kg = max(0.0, round((listing.reserved_qty_kg or 0.0) - qty_kg, 3))
    listing.committed_qty_kg = round((getattr(listing, "committed_qty_kg", 0.0) or 0.0) + qty_kg, 3)
    q = db.query(StockReservation).filter(
        StockReservation.listing_id == listing.id,
        StockReservation.status == "reserved",
    )
    if pool_offer_id:
        q = q.filter(StockReservation.pool_offer_id == pool_offer_id)
    if deal_id:
        q = q.filter(StockReservation.deal_id == deal_id)
    q.update({"status": "committed", "updated_at": datetime.now(timezone.utc)})
