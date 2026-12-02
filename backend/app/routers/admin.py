from datetime import datetime, timezone
import json
from pathlib import Path
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.db import get_db
from app.deps import build_listing_out, require_admin
from app.models.listing import Listing, MandiPrice
from app.models.pooling import (
    AuditLog,
    FarmerLot,
    FarmerSettlement,
    LotDispute,
    PaymentTransaction,
    PoolOrder,
)
from app.models.trade import Deal, Logistics, Rating
from app.models.user import User, UserKycPrivate
from app.routers.pooling import serialize_lot
from app.services.ai_advisor import CROP_CATALOG
from app.services.payment_provider import get_payment_provider
from app.services.pricing_units import compute_trust_score
from app.services.security import mask_phone
from app.services.settlement_engine import execute_idempotent_farmer_payout, sync_lot_settlement_record


router = APIRouter(prefix="/api/admin", tags=["admin"])


class AdminKycActionRequest(BaseModel):
    action: Literal["approve", "reject"]
    notes: Optional[str] = Field(default=None, max_length=300)


class AdminUserStatusRequest(BaseModel):
    is_active: bool


class AdminListingStatusRequest(BaseModel):
    status: Literal["active", "paused", "sold_out"]


class AdminEscrowRequest(BaseModel):
    escrow_status: Literal["held", "released", "disputed"]


class AdminLogisticsStatusRequest(BaseModel):
    delivery_status: Literal["pickup_scheduled", "picked_up", "in_transit", "delivered"]


class AdminMandiPriceUpsertRequest(BaseModel):
    crop_key: str = Field(..., min_length=2, max_length=64)
    display_name: str = Field(..., min_length=2, max_length=120)
    category: Literal["vegetables", "grains", "fruits", "spices", "pulses"] = "vegetables"
    mandi_price_per_kg: float = Field(..., gt=0)
    demand_trend: Literal["high", "moderate", "stable"] = "moderate"


@router.get("/overview")
def get_admin_overview(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Real-time platform KPIs for KisanSetu Admin Control Center."""
    users = db.query(User).all()
    kyc_records = db.query(UserKycPrivate).all()
    listings = db.query(Listing).all()
    deals = db.query(Deal).all()
    logistics = db.query(Logistics).all()
    ratings = db.query(Rating).all()

    farmers_count = sum(1 for u in users if u.role in {"farmer", "both"})
    buyers_count = sum(1 for u in users if u.role in {"buyer", "both"})
    verified_kyc = sum(1 for u in users if u.is_aadhaar_verified and u.role != "admin")
    pending_kyc = sum(1 for k in kyc_records if k.kyc_status in {"pending", "not_submitted"} and k.aadhaar_hash)
    suspended_users = sum(1 for u in users if not u.is_active)

    active_listings = sum(1 for l in listings if l.status == "active")
    total_volume_kg = round(sum(l.quantity_kg for l in listings), 2)

    completed_deals = [d for d in deals if d.deal_status == "completed"]
    locked_deals = [d for d in deals if d.deal_status != "completed" and d.deal_status != "cancelled"]
    total_gmv = round(sum(d.total_amount for d in deals if d.deal_status != "cancelled"), 2)
    escrow_held = round(sum(d.total_amount for d in deals if d.escrow_status == "held"), 2)
    escrow_released = round(sum(d.total_amount for d in deals if d.escrow_status == "released"), 2)

    # Extra farmer income earned vs middleman avg (18% below mandi ref)
    extra_farmer_income = 0.0
    listing_map = {l.id: l for l in listings}
    for d in deals:
        lst = listing_map.get(d.listing_id)
        mandi_ref = lst.mandi_ref_price_per_kg if lst else d.agreed_price_per_kg * 0.85
        middleman_est = mandi_ref * 0.82
        if d.agreed_price_per_kg > middleman_est:
            extra_farmer_income += (d.agreed_price_per_kg - middleman_est) * d.agreed_qty_kg
    extra_farmer_income = round(extra_farmer_income, 2)

    logistics_counts = {
        "pickup_scheduled": sum(1 for lg in logistics if lg.delivery_status == "pickup_scheduled"),
        "picked_up": sum(1 for lg in logistics if lg.delivery_status == "picked_up"),
        "in_transit": sum(1 for lg in logistics if lg.delivery_status == "in_transit"),
        "delivered": sum(1 for lg in logistics if lg.delivery_status == "delivered"),
    }
    logistics_total_cost = round(sum(lg.transport_cost for lg in logistics), 2)
    avg_platform_rating = round(
        sum(r.stars for r in ratings) / len(ratings), 2
    ) if ratings else 0.0

    return {
        "total_users": len(users),
        "farmers_count": farmers_count,
        "buyers_count": buyers_count,
        "verified_kyc_count": verified_kyc,
        "pending_kyc_count": pending_kyc,
        "suspended_users_count": suspended_users,
        "total_listings": len(listings),
        "active_listings": active_listings,
        "total_volume_kg": total_volume_kg,
        "total_deals": len(deals),
        "locked_deals": len(locked_deals),
        "completed_deals": len(completed_deals),
        "total_gmv": total_gmv,
        "escrow_held_amount": escrow_held,
        "escrow_released_amount": escrow_released,
        "extra_farmer_income": extra_farmer_income,
        "logistics_total_cost": logistics_total_cost,
        "logistics_counts": logistics_counts,
        "avg_platform_rating": avg_platform_rating,
        "total_ratings": len(ratings),
    }


@router.get("/users")
def list_admin_users(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """List all users with KYC moderation metadata (admin-only)."""
    users = db.query(User).order_by(User.created_at.desc()).all()
    kyc_map = {k.user_id: k for k in db.query(UserKycPrivate).all()}
    items = []
    for u in users:
        kyc = kyc_map.get(u.id)
        items.append(
            {
                "id": u.id,
                "name": u.name,
                "email": u.email,
                "phone_masked": mask_phone(kyc.phone_private) if kyc else None,
                "role": u.role,
                "district": u.district,
                "state": u.state,
                "is_active": u.is_active,
                "is_aadhaar_verified": u.is_aadhaar_verified,
                "kyc_status": kyc.kyc_status if kyc else "not_submitted",
                "kyc_notes": kyc.kyc_notes if kyc else None,
                "masked_aadhaar": kyc.masked_aadhaar if kyc else None,
                "has_kyc_photo": bool(kyc and kyc.aadhaar_photo_path),
                "trust_score": u.trust_score,
                "avg_rating": round(u.avg_rating, 2),
                "total_sold_kg": round(u.total_sold_kg, 2),
                "total_deals": u.total_deals,
                "created_at": u.created_at,
            }
        )
    return {"items": items}


@router.get("/kyc-photo/{user_id}")
def get_admin_kyc_photo(
    user_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Serve private Aadhaar card photo strictly to authenticated Admin reviewers."""
    kyc = db.query(UserKycPrivate).filter(UserKycPrivate.user_id == user_id).first()
    if not kyc or not kyc.aadhaar_photo_path:
        raise HTTPException(status_code=404, detail="No KYC photo uploaded for this user")

    rel = Path(kyc.aadhaar_photo_path).name
    target = settings.private_kyc_path / rel
    if not target.exists():
        raise HTTPException(status_code=404, detail="KYC image file not found on storage")

    suffix = target.suffix.lower()
    media_type = "image/png" if suffix == ".png" else "image/webp" if suffix == ".webp" else "image/jpeg"
    return Response(content=target.read_bytes(), media_type=media_type)


@router.patch("/users/{user_id}/kyc")
def admin_update_kyc_status(
    user_id: str,
    payload: AdminKycActionRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Approve or reject a user's Aadhaar KYC and update Trust Score."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    kyc = db.query(UserKycPrivate).filter(UserKycPrivate.user_id == user_id).first()
    if not kyc:
        kyc = UserKycPrivate(user_id=user_id)
        db.add(kyc)

    if payload.action == "approve":
        kyc.kyc_status = "verified"
        kyc.verified_at = datetime.now(timezone.utc)
        user.is_aadhaar_verified = True
    else:
        kyc.kyc_status = "rejected"
        user.is_aadhaar_verified = False

    kyc.kyc_notes = payload.notes or (
        "Approved by Admin" if payload.action == "approve" else "Rejected by Admin"
    )
    user.trust_score = compute_trust_score(
        is_aadhaar_verified=user.is_aadhaar_verified,
        total_deals=user.total_deals,
        avg_rating=user.avg_rating,
        rating_count=user.rating_count,
        has_location_profile=True,
    )
    db.commit()
    return {
        "user_id": user.id,
        "is_aadhaar_verified": user.is_aadhaar_verified,
        "kyc_status": kyc.kyc_status,
        "trust_score": user.trust_score,
    }


@router.patch("/users/{user_id}/status")
def admin_toggle_user_status(
    user_id: str,
    payload: AdminUserStatusRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Suspend or activate a user account."""
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Admin cannot suspend their own account")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    user.is_active = payload.is_active
    db.commit()
    return {"user_id": user.id, "is_active": user.is_active}


@router.get("/listings")
def admin_list_all_listings(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """List all marketplace listings (active, paused, sold_out) for moderation."""
    listings = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .order_by(Listing.created_at.desc())
        .all()
    )
    return {"items": [build_listing_out(item) for item in listings]}


@router.patch("/listings/{listing_id}/status")
def admin_update_listing_status(
    listing_id: str,
    payload: AdminListingStatusRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Pause, reactivate, or mark sold_out any marketplace listing."""
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    listing.status = payload.status
    db.commit()
    return {"listing_id": listing.id, "status": listing.status}


@router.delete("/listings/{listing_id}")
def admin_delete_listing(
    listing_id: str,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Delete a spam or invalid listing."""
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    db.delete(listing)
    db.commit()
    return {"deleted": True, "listing_id": listing_id}


@router.get("/deals")
def admin_list_deals(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """List all platform deals with buyer/seller names and logistics tracking."""
    deals = (
        db.query(Deal)
        .options(
            joinedload(Deal.listing),
            joinedload(Deal.buyer),
            joinedload(Deal.seller),
            joinedload(Deal.logistics),
        )
        .order_by(Deal.created_at.desc())
        .all()
    )
    items = []
    for d in deals:
        items.append(
            {
                "id": d.id,
                "crop_name": d.listing.crop_name if d.listing else "Crop",
                "buyer_name": d.buyer.name if d.buyer else d.buyer_id,
                "seller_name": d.seller.name if d.seller else d.seller_id,
                "agreed_qty_kg": d.agreed_qty_kg,
                "agreed_price_per_kg": d.agreed_price_per_kg,
                "total_amount": d.total_amount,
                "escrow_status": d.escrow_status,
                "deal_status": d.deal_status,
                "is_rated": d.is_rated,
                "created_at": d.created_at,
                "logistics": {
                    "id": d.logistics.id,
                    "vehicle_type": d.logistics.vehicle_type,
                    "distance_km": d.logistics.distance_km,
                    "transport_cost": d.logistics.transport_cost,
                    "delivery_status": d.logistics.delivery_status,
                    "pickup_address": d.logistics.pickup_address,
                    "drop_address": d.logistics.drop_address,
                }
                if d.logistics
                else None,
            }
        )
    return {"items": items}


@router.patch("/deals/{deal_id}/escrow")
def admin_update_deal_escrow(
    deal_id: str,
    payload: AdminEscrowRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin escrow override (held / released / disputed)."""
    from app.routers.deals import complete_deal_atomic

    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")

    if payload.escrow_status == "released" and deal.deal_status != "completed":
        complete_deal_atomic(deal, db)
    else:
        deal.escrow_status = payload.escrow_status
    db.commit()
    return {"deal_id": deal.id, "escrow_status": deal.escrow_status, "deal_status": deal.deal_status}


@router.patch("/logistics/{logistics_id}/status")
def admin_update_logistics_status(
    logistics_id: str,
    payload: AdminLogisticsStatusRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin dispatch update for any active shipment."""
    from app.routers.deals import complete_deal_atomic

    logistics = db.query(Logistics).filter(Logistics.id == logistics_id).first()
    if not logistics:
        raise HTTPException(status_code=404, detail="Logistics record not found")

    logistics.delivery_status = payload.delivery_status
    logistics.updated_at = datetime.now(timezone.utc)
    if logistics.deal:
        if payload.delivery_status in {"picked_up", "in_transit"} and logistics.deal.deal_status == "locked":
            logistics.deal.deal_status = "in_transit"
        elif payload.delivery_status == "delivered":
            complete_deal_atomic(logistics.deal, db)
    db.commit()
    return {"logistics_id": logistics.id, "delivery_status": logistics.delivery_status}


@router.get("/mandi-prices")
def admin_list_mandi_prices(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Return merged Mandi benchmark prices (DB overrides + defaults)."""
    db_rows = {row.crop_key: row for row in db.query(MandiPrice).all()}
    merged = {}
    for key, (cat, price, trend) in CROP_CATALOG.items():
        merged[key] = {
            "crop_key": key,
            "display_name": key.title(),
            "category": cat,
            "mandi_price_per_kg": price,
            "demand_trend": trend,
            "source": "catalog",
        }
    for key, row in db_rows.items():
        merged[key] = {
            "crop_key": row.crop_key,
            "display_name": row.display_name,
            "category": row.category,
            "mandi_price_per_kg": row.mandi_price_per_kg,
            "demand_trend": row.demand_trend,
            "source": "admin_db",
        }
    return {"items": sorted(merged.values(), key=lambda x: x["display_name"])}


@router.post("/mandi-prices")
def admin_upsert_mandi_price(
    payload: AdminMandiPriceUpsertRequest,
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Create or update a live Govt Mandi benchmark rate used by AI Fair Price Advisor."""
    key = payload.crop_key.strip().lower()
    row = db.query(MandiPrice).filter(MandiPrice.crop_key == key).first()
    if not row:
        row = MandiPrice(
            crop_key=key,
            display_name=payload.display_name.strip(),
            category=payload.category,
            mandi_price_per_kg=round(payload.mandi_price_per_kg, 2),
            demand_trend=payload.demand_trend,
        )
        db.add(row)
    else:
        row.display_name = payload.display_name.strip()
        row.category = payload.category
        row.mandi_price_per_kg = round(payload.mandi_price_per_kg, 2)
        row.demand_trend = payload.demand_trend
        row.updated_at = datetime.now(timezone.utc)

    db.commit()
    return {
        "crop_key": row.crop_key,
        "display_name": row.display_name,
        "category": row.category,
        "mandi_price_per_kg": row.mandi_price_per_kg,
        "demand_trend": row.demand_trend,
    }


class AdminDisputeDecisionRequest(BaseModel):
    resolution_notes: str = Field(..., min_length=3, max_length=500)
    action: Literal["approve_refund", "release_to_farmer", "apply_deduction"]
    approved_deduction_amount: float = Field(default=0.0, ge=0)


class AdminPayoutRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=6, max_length=120)


@router.get("/pools")
def admin_list_pool_orders(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """List all Smart Supply Pooling master orders, payments, and lot counts."""
    pools = (
        db.query(PoolOrder)
        .options(joinedload(PoolOrder.buyer), joinedload(PoolOrder.lots))
        .order_by(PoolOrder.created_at.desc())
        .all()
    )
    items = []
    for p in pools:
        pay = (
            db.query(PaymentTransaction)
            .filter(PaymentTransaction.pool_order_id == p.id)
            .order_by(PaymentTransaction.created_at.desc())
            .first()
        )
        items.append(
            {
                "id": p.id,
                "buyer_name": p.buyer.name if p.buyer else p.buyer_id,
                "crop_name": p.crop_name,
                "required_qty_kg": p.required_qty_kg,
                "secured_qty_kg": p.secured_qty_kg,
                "weighted_avg_price_per_kg": p.weighted_avg_price_per_kg,
                "total_estimated_landed_cost": p.total_estimated_landed_cost,
                "status": p.status,
                "lots_count": len(p.lots),
                "payment_ref": pay.provider_payment_ref if pay else None,
                "payment_status": pay.status if pay else "none",
                "is_simulated": pay.is_simulated if pay else True,
                "created_at": p.created_at,
            }
        )
    return {"items": items}


@router.get("/lots")
def admin_list_all_lots(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Inspect all individual farmer lots, evidence, disputes, and settlements."""
    lots = (
        db.query(FarmerLot)
        .options(
            joinedload(FarmerLot.farmer),
            joinedload(FarmerLot.buyer),
            joinedload(FarmerLot.dispute),
            joinedload(FarmerLot.settlement),
        )
        .order_by(FarmerLot.created_at.desc())
        .all()
    )
    return {"items": [serialize_lot(l) for l in lots]}


@router.post("/disputes/{dispute_id}/resolve")
def admin_resolve_dispute(
    dispute_id: str,
    payload: AdminDisputeDecisionRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin review of a lot dispute with immutable AuditLog entry."""
    dispute = db.query(LotDispute).filter(LotDispute.id == dispute_id).first()
    if not dispute:
        raise HTTPException(status_code=404, detail="Dispute not found")
    lot = (
        db.query(FarmerLot)
        .options(joinedload(FarmerLot.settlement))
        .filter(FarmerLot.id == dispute.lot_id)
        .first()
    )
    if not lot:
        raise HTTPException(status_code=404, detail="Lot not found")

    if payload.action == "approve_refund":
        lot.quality_status = "rejected"
        lot.accepted_qty_kg = 0.0
        lot.rejected_qty_kg = lot.agreed_qty_kg
        dispute.status = "resolved"
        dispute.final_resolution = payload.resolution_notes
        payment = db.query(PaymentTransaction).filter(PaymentTransaction.pool_order_id == lot.pool_order_id).first()
        refund_amt = round(lot.agreed_qty_kg * lot.agreed_price_per_kg, 2)
        if payment and payment.status in {"captured", "partially_refunded"}:
            provider = get_payment_provider(payment.provider_name)
            provider.initiate_refund(payment.provider_payment_ref or payment.provider_order_ref, refund_amt, f"adm_ref_{lot.id}")
            payment.refunded_amount = round(payment.refunded_amount + refund_amt, 2)
            payment.status = "refunded" if payment.refunded_amount >= payment.total_payable_amount else "partially_refunded"
        sync_lot_settlement_record(lot, db)
        if lot.settlement:
            lot.settlement.status = "refunded"
        lot.settlement_status = "refunded"
    else:
        qty = lot.delivered_qty_kg or lot.agreed_qty_kg
        lot.quality_status = "accepted"
        lot.accepted_qty_kg = qty
        lot.rejected_qty_kg = 0.0
        dispute.approved_adjustment_amount = payload.approved_deduction_amount
        dispute.status = "resolved"
        dispute.final_resolution = payload.resolution_notes
        sync_lot_settlement_record(lot, db, approved_deductions=payload.approved_deduction_amount)

    dispute.resolved_by_admin_id = admin.id
    dispute.updated_at = datetime.now(timezone.utc)

    db.add(
        AuditLog(
            actor_id=admin.id,
            actor_role=admin.role,
            action=f"admin_dispute_{payload.action}",
            entity_type="lot_dispute",
            entity_id=dispute.id,
            details_json=json.dumps({"lot_id": lot.id, "notes": payload.resolution_notes, "deduction": payload.approved_deduction_amount}),
        )
    )
    db.commit()
    return {"dispute_id": dispute.id, "status": dispute.status, "lot_settlement_status": lot.settlement_status}


@router.post("/settlements/{settlement_id}/payout")
def admin_trigger_settlement_payout(
    settlement_id: str,
    payload: AdminPayoutRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Execute idempotent payout for an eligible farmer lot and write AuditLog."""
    settlement = db.query(FarmerSettlement).filter(FarmerSettlement.id == settlement_id).first()
    if not settlement:
        raise HTTPException(status_code=404, detail="Settlement record not found")
    lot = db.query(FarmerLot).filter(FarmerLot.id == settlement.lot_id).first()
    if not lot:
        raise HTTPException(status_code=404, detail="Linked lot not found")

    execute_idempotent_farmer_payout(settlement, lot, payload.idempotency_key, db)
    db.add(
        AuditLog(
            actor_id=admin.id,
            actor_role=admin.role,
            action="admin_settlement_payout",
            entity_type="farmer_settlement",
            entity_id=settlement.id,
            details_json=json.dumps({"lot_id": lot.id, "payout_reference": settlement.payout_reference, "net": settlement.net_payable_amount}),
        )
    )
    db.commit()
    return {
        "settlement_id": settlement.id,
        "status": settlement.status,
        "payout_reference": settlement.payout_reference,
        "net_payable_amount": settlement.net_payable_amount,
        "is_simulated": settlement.is_simulated,
    }


@router.get("/audit-logs")
def admin_list_audit_logs(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Return immutable administrative & payment audit trail."""
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(100).all()
    return {
        "items": [
            {
                "id": l.id,
                "actor_id": l.actor_id,
                "actor_role": l.actor_role,
                "action": l.action,
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "details_json": l.details_json,
                "created_at": l.created_at,
            }
            for l in logs
        ]
    }
