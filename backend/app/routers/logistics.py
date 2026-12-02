from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models.trade import Deal, Logistics
from app.models.user import User
from app.routers.deals import complete_deal_atomic
from app.schemas.trade import (
    LogisticsBookRequest,
    LogisticsEstimateRequest,
    LogisticsEstimateResponse,
    LogisticsOut,
    LogisticsStatusUpdateRequest,
)
from app.services.geo_logistics import compute_user_distance_km, estimate_transport_cost


router = APIRouter(prefix="/api/logistics", tags=["logistics"])


def _format_address(user: User) -> str:
    return f"{user.address_line}, {user.district}, {user.state}"


def _get_authorized_deal(deal_id: str, user_id: str, db: Session) -> Deal:
    deal = db.query(Deal).filter(Deal.id == deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if user_id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized for this deal")
    return deal


@router.post("/estimate", response_model=LogisticsEstimateResponse)
def estimate_logistics(
    payload: LogisticsEstimateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Estimate Haversine distance and vehicle fare between seller and buyer."""
    deal = _get_authorized_deal(payload.deal_id, current_user.id, db)
    distance_km = compute_user_distance_km(deal.seller, deal.buyer)
    estimated_cost = estimate_transport_cost(distance_km, payload.vehicle_type)

    return LogisticsEstimateResponse(
        distance_km=distance_km,
        vehicle_type=payload.vehicle_type,
        estimated_cost=estimated_cost,
        cost_payer=payload.cost_payer,
    )


@router.post("/book", response_model=LogisticsOut, status_code=status.HTTP_201_CREATED)
def book_logistics(
    payload: LogisticsBookRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Book transport for a locked deal and initialize delivery tracking."""
    deal = _get_authorized_deal(payload.deal_id, current_user.id, db)
    if deal.deal_status in {"completed", "cancelled"}:
        raise HTTPException(status_code=400, detail=f"Cannot book logistics for a {deal.deal_status} deal")
    existing = db.query(Logistics).filter(Logistics.deal_id == deal.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Logistics already booked for this deal")

    distance_km = compute_user_distance_km(deal.seller, deal.buyer)
    transport_cost = estimate_transport_cost(distance_km, payload.vehicle_type)

    logistics = Logistics(
        deal_id=deal.id,
        pickup_address=_format_address(deal.seller),
        drop_address=_format_address(deal.buyer),
        distance_km=distance_km,
        vehicle_type=payload.vehicle_type,
        transport_cost=transport_cost,
        cost_payer=payload.cost_payer,
        delivery_status="pickup_scheduled",
    )
    if deal.deal_status == "locked":
        deal.deal_status = "in_transit"

    db.add(logistics)
    db.commit()
    db.refresh(logistics)
    return LogisticsOut.model_validate(logistics)


@router.get("/deal/{deal_id}", response_model=LogisticsOut)
def get_logistics_by_deal(
    deal_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve transport booking and status for a given deal."""
    _get_authorized_deal(deal_id, current_user.id, db)
    logistics = db.query(Logistics).filter(Logistics.deal_id == deal_id).first()
    if not logistics:
        raise HTTPException(status_code=404, detail="Logistics not booked for this deal")
    return LogisticsOut.model_validate(logistics)


@router.patch("/{logistics_id}/status", response_model=LogisticsOut)
def update_logistics_status(
    logistics_id: str,
    payload: LogisticsStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update delivery status; marking 'delivered' atomically completes the linked deal."""
    logistics = db.query(Logistics).filter(Logistics.id == logistics_id).first()
    if not logistics:
        raise HTTPException(status_code=404, detail="Logistics record not found")

    deal = logistics.deal
    if not deal or current_user.id not in {deal.buyer_id, deal.seller_id}:
        raise HTTPException(status_code=403, detail="Not authorized to update this logistics record")
    if deal.deal_status == "cancelled":
        raise HTTPException(status_code=400, detail="Cannot update logistics for a cancelled deal")
    if (logistics.delivery_status == "delivered" or deal.deal_status == "completed") and payload.delivery_status != "delivered":
        raise HTTPException(status_code=400, detail="Delivered shipments cannot transition backwards")

    logistics.delivery_status = payload.delivery_status
    logistics.updated_at = datetime.now(timezone.utc)

    if payload.delivery_status in {"picked_up", "in_transit"} and deal.deal_status == "locked":
        deal.deal_status = "in_transit"
    elif payload.delivery_status == "delivered":
        complete_deal_atomic(deal, db)

    db.commit()
    db.refresh(logistics)
    return LogisticsOut.model_validate(logistics)
