from datetime import datetime, timedelta, timezone
import json
from typing import List, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.db import get_db
from app.deps import get_current_user
from app.models.listing import Listing
from app.models.pooling import (
    AuditLog,
    FarmerLot,
    FarmerSettlement,
    LotDispute,
    PaymentTransaction,
    PoolOffer,
    PoolOrder,
)
from app.models.user import User
from app.schemas.pooling import (
    BuyerLoadingConfirmRequest,
    BuyerShortfallActionRequest,
    FarmerLotOut,
    LotDeliveryUpdateRequest,
    LotDisputeResolveRequest,
    LotQualityVerifyRequest,
    MutualConsentDecisionRequest,
    PaymentInitiateRequest,
    PaymentTransactionOut,
    PaymentWebhookRequest,
    SandboxPaymentConfirmRequest,
)
from app.routers.pooling import serialize_lot
from app.services.pool_lifecycle import (
    log_pool_activity,
    recalculate_pool_totals,
    release_offer_reservation,
    trigger_automatic_replacement,
)
from app.services.pool_matcher import compute_pool_combinations
from app.services.payment_provider import get_payment_provider
from app.services.pricing_units import compute_trust_score, refresh_user_trust_scores
from app.services.settlement_engine import (
    execute_idempotent_farmer_payout,
    sync_lot_settlement_record,
)


router = APIRouter(tags=["lots-and-payments"])


def _sync_master_pool_status(pool: PoolOrder, db: Session) -> None:
    lots = db.query(FarmerLot).filter(FarmerLot.pool_order_id == pool.id).all()
    if not lots:
        return
    all_done = all(
        l.quality_status in {"accepted", "partially_accepted", "rejected"}
        and (l.settlement_status in {"eligible", "settled", "refunded"} or (l.dispute and l.dispute.status == "resolved"))
        for l in lots
    )
    any_accepted = any(l.quality_status in {"accepted", "partially_accepted"} for l in lots)
    any_rejected = any(l.quality_status in {"rejected", "disputed"} for l in lots)
    if all_done:
        pool.status = "partially_completed" if (any_accepted and any_rejected) else "completed"
    elif any(l.delivery_status in {"dispatched", "in_transit", "delivered"} for l in lots):
        pool.status = "in_fulfilment"


def _consume_lot_listing_stock(lot: FarmerLot, accepted_qty: float, db: Session) -> None:
    """Finalize physical stock deduction and release remaining reservation/commitment for a verified lot."""
    listing = db.query(Listing).filter(Listing.id == lot.listing_id).first()
    if listing:
        rem_agreed = lot.agreed_qty_kg
        committed = float(getattr(listing, "committed_qty_kg", 0.0) or 0.0)
        if committed >= rem_agreed:
            listing.committed_qty_kg = max(0.0, round(committed - rem_agreed, 3))
        else:
            listing.committed_qty_kg = 0.0
            listing.reserved_qty_kg = max(
                0.0, round((listing.reserved_qty_kg or 0.0) - (rem_agreed - committed), 3)
            )
        listing.quantity_kg = max(0.0, round(listing.quantity_kg - accepted_qty, 3))
        if listing.quantity_kg <= 0:
            listing.status = "sold_out"

    if accepted_qty > 0:
        seller = db.query(User).filter(User.id == lot.farmer_id).first()
        buyer = db.query(User).filter(User.id == lot.buyer_id).first()
        if seller:
            seller.total_sold_kg = round(seller.total_sold_kg + accepted_qty, 3)
            seller.total_deals += 1
            refresh_user_trust_scores(seller, seller_value_inr=accepted_qty * lot.agreed_price_per_kg)
        if buyer:
            buyer.total_bought_kg = round(buyer.total_bought_kg + accepted_qty, 3)
            buyer.total_deals += 1
            refresh_user_trust_scores(buyer, buyer_value_inr=accepted_qty * lot.agreed_price_per_kg)


# ------------------ FARMER & BUYER LOT WORKFLOW ------------------

@router.get("/api/lots/farmer/my", response_model=List[FarmerLotOut])
def list_my_farmer_lots(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lots = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.farmer_id == current_user.id)
        .order_by(FarmerLot.created_at.desc())
        .all()
    )
    return [serialize_lot(l) for l in lots]


@router.get("/api/lots/buyer/my")
def list_buyer_pool_lots_and_settlements(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Buyer Pool Offer & Lot Settlement hub: seller-wise lots, platform deposit status, loading confirmation & shortfall actions."""
    pools = (
        db.query(PoolOrder)
        .filter(PoolOrder.buyer_id == current_user.id)
        .order_by(PoolOrder.created_at.desc())
        .all()
    )
    items = []
    for pool in pools:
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
        if not lots:
            continue
        pay_tx = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.pool_order_id == pool.id)
            .order_by(PaymentTransaction.created_at.desc())
            .first()
        )
        lot_rows = []
        for l in lots:
            agreed_amt = round(l.agreed_qty_kg * l.agreed_price_per_kg, 2)
            loaded_kg = round(l.accepted_qty_kg or 0.0, 3)
            shortfall_kg = round(max(0.0, l.agreed_qty_kg - loaded_kg), 3) if l.buyer_acknowledged else 0.0
            leftover_amt = round(shortfall_kg * l.agreed_price_per_kg, 2) if shortfall_kg > 0 else 0.0
            serialized = serialize_lot(l).model_dump()
            serialized["agreed_amount"] = agreed_amt
            serialized["loaded_qty_kg"] = loaded_kg
            serialized["shortfall_kg"] = shortfall_kg
            serialized["leftover_amount"] = leftover_amt
            serialized["aadhaar_payout_mode"] = "Aadhaar-Seeded SANDBOX Demo"
            lot_rows.append(serialized)

        items.append(
            {
                "pool_order_id": pool.id,
                "crop_name": pool.crop_name,
                "pool_status": pool.status,
                "required_qty_kg": pool.required_qty_kg,
                "total_estimated_landed_cost": pool.total_estimated_landed_cost,
                "payment_deposited": bool(pay_tx and pay_tx.status == "captured"),
                "payment": PaymentTransactionOut.model_validate(pay_tx).model_dump() if pay_tx else None,
                "lots": lot_rows,
            }
        )
    return {"items": items, "is_sandbox": True}


@router.post("/api/lots/{lot_id}/buyer-confirm-loading")
def buyer_confirm_loaded_and_settle_farmer(
    lot_id: str,
    payload: BuyerLoadingConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Buyer confirms loaded qty -> immediately settles loaded amount to seller via Sandbox Aadhaar-seeded payout."""
    lot = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    if lot.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can confirm lot loading")
    if lot.buyer_acknowledged or (
        lot.settlement_status == "settled" and lot.settlement and lot.settlement.status == "paid"
    ):
        raise HTTPException(status_code=400, detail="This lot is already loaded and paid to seller")

    pay_tx = (
        db.query(PaymentTransaction)
        .filter(
            PaymentTransaction.pool_order_id == lot.pool_order_id,
            PaymentTransaction.status == "captured",
        )
        .first()
    )
    if not pay_tx:
        raise HTTPException(
            status_code=400,
            detail="कृपया पहले प्लेटफ़ॉर्म में पूरा भुगतान (SANDBOX) जमा करें, तभी लोडिंग पर विक्रेता को पैसा जाएगा।",
        )

    if payload.loaded_qty_kg > lot.agreed_qty_kg:
        raise HTTPException(
            status_code=400,
            detail=f"Loaded quantity ({payload.loaded_qty_kg:g} kg) cannot exceed agreed quantity ({lot.agreed_qty_kg:g} kg).",
        )

    loaded_kg = round(payload.loaded_qty_kg, 3)
    shortfall_kg = round(max(0.0, lot.agreed_qty_kg - loaded_kg), 3)
    now = datetime.now(timezone.utc)

    lot.delivered_qty_kg = loaded_kg
    lot.accepted_qty_kg = loaded_kg
    lot.rejected_qty_kg = shortfall_kg
    lot.buyer_acknowledged = True
    lot.delivery_status = "delivered"
    lot.delivered_at = now
    lot.quality_status = "accepted" if shortfall_kg <= 0 else "partially_accepted"
    lot.inspection_notes = payload.notes or f"Loaded {loaded_kg:g} kg confirmed by buyer"
    lot.updated_at = now

    _consume_lot_listing_stock(lot, loaded_kg, db)
    settlement = sync_lot_settlement_record(lot, db)
    db.flush()

    idem_key = f"aadhaar_load_{lot.id}"
    execute_idempotent_farmer_payout(settlement, lot, idem_key, db)
    if settlement.payout_reference and not str(settlement.payout_reference).startswith("AADHAAR"):
        settlement.payout_reference = f"AADHAAR-SBX-{settlement.payout_reference}"

    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()
    if pool:
        _sync_master_pool_status(pool, db)
        log_pool_activity(
            db,
            pool.id,
            "loading_confirmed_aadhaar_payout",
            (
                f"Buyer confirmed {loaded_kg:g} kg loaded for {lot.farmer.name if lot.farmer else lot.farmer_id}; "
                f"₹{settlement.net_payable_amount:g} sent via Aadhaar-Seeded SANDBOX Payout ({settlement.payout_reference})."
            ),
            audience="both",
        )

    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_role=current_user.role,
            action="buyer_loading_confirmed_aadhaar_payout_sandbox",
            entity_type="farmer_lot",
            entity_id=lot.id,
            details_json=json.dumps(
                {
                    "loaded_qty_kg": loaded_kg,
                    "shortfall_kg": shortfall_kg,
                    "net_paid_to_farmer": settlement.net_payable_amount,
                    "payout_reference": settlement.payout_reference,
                    "is_simulated": True,
                }
            ),
        )
    )
    db.commit()
    db.refresh(lot)
    res = serialize_lot(lot).model_dump()
    res["shortfall_kg"] = shortfall_kg
    res["leftover_amount"] = round(shortfall_kg * lot.agreed_price_per_kg, 2)
    return res


@router.post("/api/lots/{lot_id}/shortfall-action")
def handle_buyer_loading_shortfall(
    lot_id: str,
    payload: BuyerShortfallActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """When loaded qty < agreed qty, Buyer can look for nearby replacement sellers OR refund remaining balance."""
    lot = (
        db.query(FarmerLot)
        .options(joinedload(FarmerLot.farmer), joinedload(FarmerLot.settlement), joinedload(FarmerLot.dispute))
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    if lot.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can trigger shortfall resolution")

    shortfall_kg = round(max(0.0, lot.agreed_qty_kg - (lot.accepted_qty_kg or 0.0)), 3)
    if shortfall_kg <= 0:
        raise HTTPException(status_code=400, detail="No leftover shortfall on this lot")
    if lot.rejection_reason and (
        lot.rejection_reason.startswith("SANDBOX_REFUND:")
        or lot.rejection_reason.startswith("NEARBY_REPLACEMENT_SENT")
    ):
        raise HTTPException(
            status_code=400,
            detail="इस लॉट की बची मात्रा पर पहले ही कार्रवाई (रिफंड/रिप्लेसमेंट) हो चुकी है।",
        )

    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()
    leftover_amount = round(shortfall_kg * lot.agreed_price_per_kg, 2)

    if payload.action == "find_nearby_seller":
        sent_count = 0
        if pool:
            sent_count = trigger_automatic_replacement(
                pool,
                db,
                shortfall_kg=shortfall_kg,
                failed_offer=None,
                allow_when_confirmed=True,
            )
            log_pool_activity(
                db,
                pool.id,
                "buyer_shortfall_nearby_search",
                f"Buyer searched nearby sellers for leftover {shortfall_kg:g} kg; sent {sent_count} new offer(s).",
                audience="buyer",
            )
        lot.rejection_reason = f"NEARBY_REPLACEMENT_SENT ({sent_count} offer(s) for {shortfall_kg:g} kg)"
        db.commit()
        return {
            "action": "find_nearby_seller",
            "shortfall_kg": shortfall_kg,
            "replacement_offers_sent": sent_count,
            "message": (
                f"नज़दीकी विक्रेताओं को बचे हुए {shortfall_kg:g} kg के लिए {sent_count} ऑफ़र भेजे गए।"
                if sent_count > 0
                else "अभी नज़दीकी अतिरिक्त स्टॉक उपलब्ध नहीं है; आप रिफंड विकल्प चुन सकते हैं।"
            ),
        }

    pay_tx = (
        db.query(PaymentTransaction)
        .filter(
            PaymentTransaction.pool_order_id == lot.pool_order_id,
            PaymentTransaction.status == "captured",
        )
        .first()
    )
    if not pay_tx:
        raise HTTPException(status_code=400, detail="No captured sandbox payment found to refund")

    pay_tx.refunded_amount = round(
        min(pay_tx.total_payable_amount, (pay_tx.refunded_amount or 0.0) + leftover_amount),
        2,
    )
    lot.rejection_reason = f"SANDBOX_REFUND: ₹{leftover_amount:g} refunded to buyer"
    if pool:
        log_pool_activity(
            db,
            pool.id,
            "buyer_shortfall_refunded",
            f"SANDBOX Refund: ₹{leftover_amount:g} refunded to buyer for unloaded {shortfall_kg:g} kg.",
            audience="buyer",
        )
    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_role=current_user.role,
            action="buyer_shortfall_refund_sandbox",
            entity_type="farmer_lot",
            entity_id=lot.id,
            details_json=json.dumps({"shortfall_kg": shortfall_kg, "refunded_inr": leftover_amount, "is_simulated": True}),
        )
    )
    db.commit()
    return {
        "action": "refund_remaining",
        "shortfall_kg": shortfall_kg,
        "refunded_amount": leftover_amount,
        "total_refunded_on_pool": pay_tx.refunded_amount,
        "is_simulated": True,
        "message": f"बची हुई राशि ₹{leftover_amount:g} खरीदार को SANDBOX मोड में रिफंड कर दी गई।",
    }


@router.get("/api/lots/{lot_id}", response_model=FarmerLotOut)
def get_lot_detail(
    lot_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    lot = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    if current_user.role != "admin" and current_user.id not in {lot.buyer_id, lot.farmer_id}:
        raise HTTPException(status_code=403, detail="Not authorized to view this lot")
    return serialize_lot(lot)


@router.post("/api/lots/{lot_id}/delivery", response_model=FarmerLotOut)
def update_lot_delivery(
    lot_id: str,
    payload: LotDeliveryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Farmer updates lot delivery lifecycle, weighment details, and evidence photos."""
    lot = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    if current_user.id != lot.farmer_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only the assigned farmer can update delivery")
    if lot.settlement_status == "settled" and payload.delivery_status != "delivered":
        raise HTTPException(status_code=400, detail="Settled lots cannot revert delivery status")
    if lot.delivery_status == "delivered" and payload.delivery_status != "delivered":
        raise HTTPException(status_code=400, detail="Delivered lot cannot transition backwards")

    lot.delivery_status = payload.delivery_status
    if payload.delivered_qty_kg is not None:
        lot.delivered_qty_kg = round(payload.delivered_qty_kg, 3)
    if payload.weighment_slip_no is not None:
        lot.weighment_slip_no = payload.weighment_slip_no.strip()
    if payload.weighment_details is not None:
        lot.weighment_details = payload.weighment_details.strip()
    if payload.evidence_photos:
        for url in payload.evidence_photos:
            u = str(url).strip()
            if u and not (u.startswith("/media/") or u.startswith("http://") or u.startswith("https://")):
                raise HTTPException(status_code=400, detail="Invalid evidence photo URL")
        lot.evidence_photos_json = json.dumps(payload.evidence_photos)

    if payload.delivery_status == "delivered":
        lot.delivered_at = datetime.now(timezone.utc)
        if lot.delivered_qty_kg is None:
            lot.delivered_qty_kg = lot.agreed_qty_kg
        if lot.quality_status == "pending":
            lot.quality_status = "under_inspection"

    lot.updated_at = datetime.now(timezone.utc)
    sync_lot_settlement_record(lot, db)

    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()
    if pool:
        _sync_master_pool_status(pool, db)
        log_pool_activity(
            db,
            pool.id,
            "lot_delivery_updated",
            f"Farmer lot {lot.id[:8]} marked {payload.delivery_status}.",
            audience="buyer",
        )

    db.commit()
    db.refresh(lot)
    return serialize_lot(lot)


@router.post("/api/lots/{lot_id}/verify-quality", response_model=FarmerLotOut)
def buyer_verify_lot_quality(
    lot_id: str,
    payload: LotQualityVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Buyer marks individual farmer lot as accepted, partially_accepted, rejected, or disputed."""
    lot = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    if current_user.id != lot.buyer_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only the buyer can verify lot quality")

    if lot.settlement_status == "settled":
        raise HTTPException(status_code=400, detail="Cannot re-verify an already settled lot")

    delivered_base = lot.delivered_qty_kg if lot.delivered_qty_kg is not None else lot.agreed_qty_kg
    lot.buyer_acknowledged = payload.buyer_acknowledged
    lot.inspection_notes = payload.inspection_notes
    lot.quality_status = payload.quality_status
    lot.updated_at = datetime.now(timezone.utc)

    if payload.quality_status == "under_inspection":
        sync_lot_settlement_record(lot, db)
        db.commit()
        db.refresh(lot)
        return serialize_lot(lot)

    if payload.quality_status == "accepted":
        acc = payload.accepted_qty_kg if payload.accepted_qty_kg is not None else delivered_base
        if acc <= 0 or acc > lot.agreed_qty_kg:
            raise HTTPException(status_code=400, detail="accepted_qty_kg must be within agreed quantity")
        lot.accepted_qty_kg = round(acc, 3)
        lot.rejected_qty_kg = round(max(0.0, lot.agreed_qty_kg - lot.accepted_qty_kg), 3)
        _consume_lot_listing_stock(lot, lot.accepted_qty_kg, db)
        sync_lot_settlement_record(lot, db)
    elif payload.quality_status == "partially_accepted":
        if payload.accepted_qty_kg is None or payload.accepted_qty_kg <= 0 or payload.accepted_qty_kg >= lot.agreed_qty_kg:
            raise HTTPException(
                status_code=400,
                detail="For partially_accepted, accepted_qty_kg must be > 0 and < agreed_qty_kg",
            )
        lot.accepted_qty_kg = round(payload.accepted_qty_kg, 3)
        lot.rejected_qty_kg = round(lot.agreed_qty_kg - lot.accepted_qty_kg, 3)
        lot.rejection_reason = payload.rejection_reason or "Partial quantity rejected during quality inspection"
        _consume_lot_listing_stock(lot, lot.accepted_qty_kg, db)
        sync_lot_settlement_record(lot, db)

        # Open dispute record ONLY for rejected shortfall while keeping accepted quantity eligible
        if not lot.dispute:
            db.add(
                LotDispute(
                    lot_id=lot.id,
                    raised_by_id=current_user.id,
                    reason=lot.rejection_reason,
                    buyer_comments=payload.inspection_notes,
                    status="open",
                )
            )
    else:  # rejected or disputed
        lot.accepted_qty_kg = 0.0
        lot.rejected_qty_kg = lot.agreed_qty_kg
        lot.rejection_reason = payload.rejection_reason or "Lot rejected / disputed during inspection"
        if not lot.dispute:
            db.add(
                LotDispute(
                    lot_id=lot.id,
                    raised_by_id=current_user.id,
                    reason=lot.rejection_reason,
                    buyer_comments=payload.inspection_notes,
                    status="open",
                )
            )
        db.flush()
        sync_lot_settlement_record(lot, db)

    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()
    if pool:
        _sync_master_pool_status(pool, db)
        log_pool_activity(
            db,
            pool.id,
            "lot_quality_verified",
            f"Lot {lot.id[:8]} marked {lot.quality_status} (accepted {lot.accepted_qty_kg:g} kg).",
            audience="both",
        )

    db.commit()
    db.refresh(lot)
    return serialize_lot(lot)


@router.post("/api/lots/{lot_id}/dispute/resolve", response_model=FarmerLotOut)
def resolve_rejected_lot(
    lot_id: str,
    payload: LotDisputeResolveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Buyer initiates structured resolution for a rejected/partially accepted lot (never forces price cut)."""
    lot = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")
    if current_user.id != lot.buyer_id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Only buyer or admin can propose resolution")

    dispute = lot.dispute
    if not dispute:
        dispute = LotDispute(
            lot_id=lot.id,
            raised_by_id=current_user.id,
            reason=lot.rejection_reason or "Quality dispute",
            status="open",
        )
        db.add(dispute)
        db.flush()

    dispute.resolution_type = payload.resolution_type
    dispute.buyer_comments = payload.comment or dispute.buyer_comments
    dispute.updated_at = datetime.now(timezone.utc)

    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()

    if payload.resolution_type == "mutual_price_adjustment":
        if payload.proposed_price_per_kg is None:
            raise HTTPException(status_code=400, detail="proposed_price_per_kg is required for price adjustment")
        # Never force a price reduction on a farmer: require explicit farmer_agreed = True
        dispute.proposed_price_per_kg = round(payload.proposed_price_per_kg, 2)
        dispute.buyer_agreed = True
        dispute.farmer_agreed = False
        dispute.status = "awaiting_mutual_consent"
    elif payload.resolution_type == "admin_review":
        dispute.status = "escalated"
    elif payload.resolution_type == "return_refund":
        # Release unused reservation & mark lot refunded
        listing = db.query(Listing).filter(Listing.id == lot.listing_id).first()
        if listing and lot.accepted_qty_kg == 0:
            listing.reserved_qty_kg = max(0.0, round((listing.reserved_qty_kg or 0.0) - lot.agreed_qty_kg, 3))
        refund_amt = round(lot.rejected_qty_kg * lot.agreed_price_per_kg, 2)
        payment = db.query(PaymentTransaction).filter(PaymentTransaction.pool_order_id == lot.pool_order_id).first()
        if payment and payment.status in {"captured", "partially_refunded"} and refund_amt > 0:
            provider = get_payment_provider(payment.provider_name)
            provider.initiate_refund(
                payment.provider_payment_ref or payment.provider_order_ref,
                refund_amt,
                f"ref_{lot.id}",
            )
            payment.refunded_amount = round(payment.refunded_amount + refund_amt, 2)
            payment.status = "refunded" if payment.refunded_amount >= payment.total_payable_amount else "partially_refunded"
        dispute.status = "resolved"
        dispute.final_resolution = f"Returned & refunded ₹{refund_amt:g} for rejected {lot.rejected_qty_kg:g} kg."
        if lot.settlement:
            lot.settlement.status = "refunded"
        lot.settlement_status = "refunded"
    elif payload.resolution_type == "replace_lot":
        qty_needed = lot.rejected_qty_kg or lot.agreed_qty_kg
        if not pool:
            raise HTTPException(status_code=400, detail="Parent pool order not found")
        combos = compute_pool_combinations(
            db=db,
            buyer_id=pool.buyer_id,
            crop_name=pool.crop_name,
            required_qty_kg=qty_needed,
            required_grade=pool.required_grade,
            max_price_per_kg=pool.max_price_per_kg,
            delivery_lat=pool.delivery_lat,
            delivery_lng=pool.delivery_lng,
            delivery_district=pool.delivery_district,
            delivery_state=pool.delivery_state,
            max_distance_km=pool.max_distance_km,
            required_delivery_date=pool.required_delivery_date,
            excluded_listing_ids={lot.listing_id},
            excluded_farmer_ids={lot.farmer_id},
        )
        chosen = combos[0]
        if not chosen["allocations"]:
            raise HTTPException(status_code=400, detail="No compatible replacement farmer found for rejected lot")
        deadline = datetime.now(timezone.utc) + timedelta(minutes=60)
        for alloc in chosen["allocations"]:
            db.add(
                PoolOffer(
                    pool_order_id=pool.id,
                    listing_id=alloc["listing_id"],
                    farmer_id=alloc["farmer_id"],
                    requested_qty_kg=alloc["allocated_qty_kg"],
                    offered_price_per_kg=alloc["unit_price_per_kg"],
                    distance_km=alloc["distance_km"],
                    is_replacement=True,
                    replaces_offer_id=lot.pool_offer_id,
                    status="pending",
                    response_deadline=deadline,
                )
            )
        pool.status = "collecting_consent"
        dispute.status = "resolved"
        dispute.final_resolution = f"Replacement offer dispatched to backup farmer(s) for {qty_needed:g} kg."

    if pool:
        _sync_master_pool_status(pool, db)
    db.commit()
    db.refresh(lot)
    return serialize_lot(lot)


@router.post("/api/lots/{lot_id}/dispute/farmer-consent", response_model=FarmerLotOut)
def farmer_respond_mutual_adjustment(
    lot_id: str,
    payload: MutualConsentDecisionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Farmer explicitly agrees or declines a proposed mutual price adjustment."""
    lot = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .filter(FarmerLot.id == lot_id)
        .first()
    )
    if not lot or not lot.dispute:
        raise HTTPException(status_code=404, detail="Lot dispute not found")
    if current_user.id != lot.farmer_id:
        raise HTTPException(status_code=403, detail="Only the farmer can consent to price adjustment")

    dispute = lot.dispute
    if dispute.resolution_type != "mutual_price_adjustment" or dispute.proposed_price_per_kg is None:
        raise HTTPException(status_code=400, detail="No mutual price adjustment proposal pending")

    dispute.farmer_response = payload.response_note
    dispute.farmer_agreed = payload.agree
    dispute.updated_at = datetime.now(timezone.utc)

    if payload.agree and dispute.buyer_agreed:
        old_price = lot.agreed_price_per_kg
        new_price = dispute.proposed_price_per_kg
        qty = lot.delivered_qty_kg or lot.agreed_qty_kg
        lot.agreed_price_per_kg = new_price
        lot.quality_status = "accepted"
        lot.accepted_qty_kg = qty
        lot.rejected_qty_kg = 0.0
        dispute.approved_adjustment_amount = round(max(0.0, (old_price - new_price) * qty), 2)
        dispute.status = "resolved"
        dispute.final_resolution = f"Mutually agreed revised rate ₹{new_price:g}/kg accepted by both buyer and farmer."
        _consume_lot_listing_stock(lot, qty, db)
        sync_lot_settlement_record(lot, db)
    else:
        dispute.status = "escalated"
        dispute.final_resolution = "Farmer declined price reduction; escalated for Admin review or return/refund."

    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()
    if pool:
        _sync_master_pool_status(pool, db)

    db.commit()
    db.refresh(lot)
    return serialize_lot(lot)


# ------------------ PAYMENTS & WEBHOOKS (ABSTRACTION + SANDBOX) ------------------

@router.get("/api/payments/pool/{pool_order_id}/summary")
def get_pool_payment_summary(
    pool_order_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return itemized payment breakdown with explicit sandbox/provider disclosure."""
    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_order_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if current_user.role != "admin" and current_user.id != pool.buyer_id:
        raise HTTPException(status_code=403, detail="Not authorized")

    lots = (
        db.query(FarmerLot)
        .options(joinedload(FarmerLot.farmer))
        .filter(FarmerLot.pool_order_id == pool.id)
        .all()
    )
    farmer_breakdown = [
        {
            "lot_id": l.id,
            "farmer_id": l.farmer_id,
            "farmer_name": l.farmer.name if l.farmer else l.farmer_id,
            "agreed_qty_kg": l.agreed_qty_kg,
            "agreed_price_per_kg": l.agreed_price_per_kg,
            "produce_amount": round(l.agreed_qty_kg * l.agreed_price_per_kg, 2),
        }
        for l in lots
    ]
    subtotal = round(sum(item["produce_amount"] for item in farmer_breakdown), 2)
    existing_payment = (
        db.query(PaymentTransaction)
        .filter(PaymentTransaction.pool_order_id == pool.id)
        .order_by(PaymentTransaction.created_at.desc())
        .first()
    )
    return {
        "pool_order_id": pool.id,
        "provider_name": "sandbox_pg",
        "is_simulated": True,
        "compliance_notice": "SANDBOX / MOCK PAYMENT FLOW: No real bank or RBI nodal escrow custody is active in development mode.",
        "farmer_breakdown": farmer_breakdown,
        "subtotal_produce_amount": subtotal,
        "transport_charges": pool.estimated_transport_cost,
        "handling_charges": pool.handling_charges,
        "other_charges": pool.platform_fee,
        "total_payable_amount": round(subtotal + pool.estimated_transport_cost + pool.handling_charges + pool.platform_fee, 2),
        "existing_payment": PaymentTransactionOut.model_validate(existing_payment) if existing_payment else None,
    }


@router.post("/api/payments/pool/{pool_order_id}/initiate", response_model=PaymentTransactionOut, status_code=status.HTTP_201_CREATED)
def initiate_pool_payment(
    pool_order_id: str,
    payload: PaymentInitiateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Idempotently initiate collection payment for a confirmed pooled order."""
    existing_idem = (
        db.query(PaymentTransaction)
        .filter(PaymentTransaction.idempotency_key == payload.idempotency_key)
        .first()
    )
    if existing_idem:
        if existing_idem.buyer_id != current_user.id or existing_idem.pool_order_id != pool_order_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Idempotency key belongs to another payment transaction",
            )
        return PaymentTransactionOut.model_validate(existing_idem)

    pool = db.query(PoolOrder).filter(PoolOrder.id == pool_order_id).first()
    if not pool:
        raise HTTPException(status_code=404, detail="Pool order not found")
    if pool.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer can initiate payment")
    if pool.status not in {"confirmed", "payment_authorized"}:
        raise HTTPException(status_code=400, detail="Pool order must be confirmed before payment")

    lots = db.query(FarmerLot).filter(FarmerLot.pool_order_id == pool.id).all()
    subtotal = round(sum(l.agreed_qty_kg * l.agreed_price_per_kg for l in lots), 2)
    total_payable = round(subtotal + pool.estimated_transport_cost + pool.handling_charges + pool.platform_fee, 2)

    provider = get_payment_provider(payload.provider_name)
    order_res = provider.create_collection_order(pool.id, total_payable, payload.idempotency_key)

    tx = PaymentTransaction(
        pool_order_id=pool.id,
        buyer_id=current_user.id,
        provider_name=provider.provider_name,
        is_simulated=provider.is_simulated,
        idempotency_key=payload.idempotency_key,
        provider_order_ref=order_res["provider_order_ref"],
        subtotal_produce_amount=subtotal,
        transport_charges=pool.estimated_transport_cost,
        handling_charges=pool.handling_charges,
        other_charges=pool.platform_fee,
        total_payable_amount=total_payable,
        status="initiated",
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return PaymentTransactionOut.model_validate(tx)


@router.post("/api/payments/{payment_id}/sandbox-confirm", response_model=PaymentTransactionOut)
def sandbox_confirm_payment(
    payment_id: str,
    payload: SandboxPaymentConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Simulate sandbox payment capture or failure (clearly marked is_simulated=True)."""
    tx = db.query(PaymentTransaction).filter(PaymentTransaction.id == payment_id).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Payment transaction not found")
    if tx.buyer_id != current_user.id and current_user.role != "admin":
        raise HTTPException(status_code=403, detail="Not authorized for this payment")
    if not tx.is_simulated:
        raise HTTPException(status_code=400, detail="Sandbox confirmation is disabled for live gateway transactions")
    if tx.status == "captured":
        return PaymentTransactionOut.model_validate(tx)

    tx.provider_payment_ref = f"sbx_payref_{uuid.uuid4().hex[:10]}"
    tx.status = payload.simulate_outcome
    tx.raw_gateway_meta_json = json.dumps({"mode": "SANDBOX_SIMULATED", "method": payload.payment_method_label})
    tx.updated_at = datetime.now(timezone.utc)

    pool = db.query(PoolOrder).filter(PoolOrder.id == tx.pool_order_id).first()
    if pool and payload.simulate_outcome == "captured":
        pool.status = "payment_authorized"
        log_pool_activity(
            db,
            pool.id,
            "payment_captured_sandbox",
            f"Sandbox payment ₹{tx.total_payable_amount:g} recorded ({tx.provider_payment_ref}). Farmers may now dispatch.",
            audience="both",
        )
    elif pool and payload.simulate_outcome == "failed":
        log_pool_activity(
            db,
            pool.id,
            "payment_failed",
            "Sandbox payment failed; buyer may retry payment.",
            audience="buyer",
        )

    db.commit()
    db.refresh(tx)
    return PaymentTransactionOut.model_validate(tx)


@router.post("/api/payments/webhook")
def handle_payment_webhook(
    payload: PaymentWebhookRequest,
    db: Session = Depends(get_db),
):
    """Verify HMAC signature and idempotently process gateway webhooks."""
    provider = get_payment_provider()
    canonical_body = f"{payload.provider_order_ref}:{payload.provider_payment_ref}:{payload.event_status}:{payload.amount:.2f}:{payload.idempotency_key}"
    if not provider.verify_webhook_signature(canonical_body, payload.signature):
        raise HTTPException(status_code=401, detail="Invalid webhook signature")

    tx = db.query(PaymentTransaction).filter(
        PaymentTransaction.provider_order_ref == payload.provider_order_ref
    ).first()
    if not tx:
        raise HTTPException(status_code=404, detail="Payment order reference not found")

    # Deduplicate already-processed webhook event
    if tx.provider_payment_ref == payload.provider_payment_ref and tx.status == payload.event_status:
        return {"processed": True, "deduplicated": True, "status": tx.status}

    tx.provider_payment_ref = payload.provider_payment_ref
    tx.status = payload.event_status
    tx.webhook_signature_verified = True
    tx.updated_at = datetime.now(timezone.utc)

    pool = db.query(PoolOrder).filter(PoolOrder.id == tx.pool_order_id).first()
    if pool and payload.event_status == "captured" and pool.status == "confirmed":
        pool.status = "payment_authorized"

    db.add(
        AuditLog(
            actor_id=None,
            actor_role="webhook",
            action=f"payment_webhook_{payload.event_status}",
            entity_type="payment_transaction",
            entity_id=tx.id,
            details_json=json.dumps({"provider_payment_ref": payload.provider_payment_ref, "idempotency_key": payload.idempotency_key}),
        )
    )
    db.commit()
    return {"processed": True, "deduplicated": False, "status": tx.status}


# ------------------ FARMER SETTLEMENT DASHBOARD & PAYOUT ------------------

@router.get("/api/settlements/farmer/dashboard")
def get_farmer_settlement_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return transparent farmer-wise lot earnings and settlement breakdown."""
    lots = (
        db.query(FarmerLot)
        .options(joinedload(FarmerLot.settlement), joinedload(FarmerLot.buyer), joinedload(FarmerLot.dispute))
        .filter(FarmerLot.farmer_id == current_user.id)
        .order_by(FarmerLot.created_at.desc())
        .all()
    )

    total_sales_kg = 0.0
    pending_delivery = 0.0
    awaiting_acceptance = 0.0
    eligible_amt = 0.0
    paid_amt = 0.0
    disputed_amt = 0.0
    transactions = []

    for lot in lots:
        st = lot.settlement or sync_lot_settlement_record(lot, db)
        gross_expected = round(lot.agreed_qty_kg * lot.agreed_price_per_kg, 2)
        if st.status in {"eligible", "paid"}:
            total_sales_kg += lot.accepted_qty_kg
        if st.status == "pending_delivery":
            pending_delivery += st.net_payable_amount
        elif st.status == "awaiting_acceptance":
            awaiting_acceptance += st.net_payable_amount
        elif st.status == "eligible":
            eligible_amt += st.net_payable_amount
        elif st.status == "paid":
            paid_amt += st.net_payable_amount
        elif st.status in {"disputed", "refunded"}:
            disputed_amt += gross_expected

        transactions.append(
            {
                "settlement_id": st.id,
                "lot_id": lot.id,
                "pool_order_id": lot.pool_order_id,
                "crop_name": lot.crop_name,
                "buyer_name": lot.buyer.name if lot.buyer else lot.buyer_id,
                "agreed_qty_kg": lot.agreed_qty_kg,
                "accepted_qty_kg": lot.accepted_qty_kg,
                "rejected_qty_kg": lot.rejected_qty_kg,
                "agreed_price_per_kg": lot.agreed_price_per_kg,
                "delivery_status": lot.delivery_status,
                "quality_status": lot.quality_status,
                "gross_accepted_amount": st.gross_accepted_amount,
                "approved_deductions": st.approved_deductions,
                "platform_commission": st.platform_commission,
                "taxes_and_charges": st.taxes_and_charges,
                "provider_fee": st.provider_fee,
                "net_payable_amount": st.net_payable_amount,
                "payout_reference": st.payout_reference,
                "is_simulated": st.is_simulated,
                "status": st.status,
                "settled_at": st.settled_at,
            }
        )

    db.commit()
    return {
        "total_completed_sales_kg": round(total_sales_kg, 2),
        "total_amount_earned": round(eligible_amt + paid_amt, 2),
        "amount_pending_delivery": round(pending_delivery, 2),
        "amount_awaiting_acceptance": round(awaiting_acceptance, 2),
        "amount_eligible_for_settlement": round(eligible_amt, 2),
        "amount_paid": round(paid_amt, 2),
        "disputed_amount": round(disputed_amt, 2),
        "transactions": transactions,
    }


@router.post("/api/settlements/{settlement_id}/payout")
def execute_lot_payout(
    settlement_id: str,
    idempotency_key: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Admin-protected idempotent payout execution for an eligible undisputed farmer lot."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Ordinary users cannot modify settlement payout status directly; Admin or payment webhook required.",
        )

    settlement = db.query(FarmerSettlement).filter(FarmerSettlement.id == settlement_id).first()
    if not settlement:
        raise HTTPException(status_code=404, detail="Settlement record not found")
    lot = db.query(FarmerLot).filter(FarmerLot.id == settlement.lot_id).first()
    if not lot:
        raise HTTPException(status_code=404, detail="Linked lot not found")

    execute_idempotent_farmer_payout(settlement, lot, idempotency_key, db)
    pool = db.query(PoolOrder).filter(PoolOrder.id == lot.pool_order_id).first()
    if pool:
        _sync_master_pool_status(pool, db)

    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_role=current_user.role,
            action="farmer_settlement_payout",
            entity_type="farmer_settlement",
            entity_id=settlement.id,
            details_json=json.dumps(
                {
                    "lot_id": lot.id,
                    "net_payable_amount": settlement.net_payable_amount,
                    "payout_reference": settlement.payout_reference,
                    "is_simulated": settlement.is_simulated,
                }
            ),
        )
    )
    db.commit()
    db.refresh(settlement)
    return {
        "settlement_id": settlement.id,
        "lot_id": lot.id,
        "status": settlement.status,
        "payout_reference": settlement.payout_reference,
        "net_payable_amount": settlement.net_payable_amount,
        "is_simulated": settlement.is_simulated,
    }
