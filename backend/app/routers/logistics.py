from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.db import get_db
from app.deps import get_current_user
from app.models.pooling import PoolOrder
from app.models.trade import Deal, Logistics, Vehicle, VehicleBooking
from app.models.user import User
from app.routers.deals import complete_deal_atomic
from app.schemas.trade import (
    LoadingQualityCheckRequest,
    LogisticsBookRequest,
    LogisticsEstimateRequest,
    LogisticsEstimateResponse,
    LogisticsOut,
    LogisticsRescheduleRequest,
    LogisticsStatusUpdateRequest,
    VehicleBookingOut,
    VehicleBookRequest,
    VehicleCreateRequest,
    VehicleOut,
)
from app.services.geo_logistics import (
    compute_quintal_km_fare_split,
    compute_user_distance_km,
    estimate_transport_cost,
)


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


@router.get("/vehicles", response_model=List[VehicleOut])
def list_available_vehicles(
    from_district: Optional[str] = Query(default=None),
    to_district: Optional[str] = Query(default=None),
    available_date: Optional[str] = Query(default=None),
    load_mode: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Search registered vehicle owner trucks/trolleys for full or shared freight booking."""
    q = db.query(Vehicle).options(joinedload(Vehicle.owner)).filter(Vehicle.status == "available")
    if from_district and from_district.strip():
        q = q.filter(Vehicle.route_from_district.ilike(f"%{from_district.strip()}%"))
    if to_district and to_district.strip():
        q = q.filter(Vehicle.route_to_district.ilike(f"%{to_district.strip()}%"))
    if available_date and available_date.strip():
        q = q.filter(Vehicle.available_date == available_date.strip())
    if load_mode == "shared":
        q = q.filter(Vehicle.allow_shared_load.is_(True))
    vehicles = q.order_by(Vehicle.created_at.desc()).all()
    out: List[VehicleOut] = []
    for v in vehicles:
        data = VehicleOut.model_validate(v).model_dump()
        data["owner_name"] = v.owner.name if v.owner else None
        out.append(VehicleOut(**data))
    return out


@router.post("/vehicles", response_model=VehicleOut, status_code=status.HTTP_201_CREATED)
def register_vehicle_listing(
    payload: VehicleCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Vehicle Owner registers a truck/trolley route, capacity (quintal), and availability date."""
    vehicle = Vehicle(
        owner_id=current_user.id,
        vehicle_type=payload.vehicle_type,
        vehicle_number=payload.vehicle_number,
        capacity_kg=round(payload.capacity_quintal * 100.0, 2),
        route_from_district=payload.route_from_district.strip(),
        route_to_district=payload.route_to_district.strip(),
        available_date=payload.available_date.strip(),
        rate_per_km=payload.rate_per_km,
        allow_shared_load=payload.allow_shared_load,
        wait_minutes_limit=payload.wait_minutes_limit,
        status="available",
    )
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    data = VehicleOut.model_validate(vehicle).model_dump()
    data["owner_name"] = current_user.name
    return VehicleOut(**data)


@router.post("/vehicles/{vehicle_id}/book", response_model=VehicleBookingOut, status_code=status.HTTP_201_CREATED)
def book_vehicle_freight(
    vehicle_id: str,
    payload: VehicleBookRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Book full or shared freight with proportional quintal-km fare splitting."""
    vehicle = db.query(Vehicle).filter(Vehicle.id == vehicle_id).first()
    if not vehicle or vehicle.status != "available":
        raise HTTPException(status_code=404, detail="Vehicle not available")
    if payload.load_mode == "shared" and not vehicle.allow_shared_load:
        raise HTTPException(status_code=400, detail="This vehicle only accepts full-load bookings")

    if payload.deal_id:
        deal = db.query(Deal).filter(Deal.id == payload.deal_id).first()
        if not deal or current_user.id not in {deal.buyer_id, deal.seller_id}:
            raise HTTPException(status_code=403, detail="Not authorized to link this deal to freight")
    if payload.pool_order_id:
        pool = db.query(PoolOrder).filter(PoolOrder.id == payload.pool_order_id).first()
        if not pool or pool.buyer_id != current_user.id:
            raise HTTPException(status_code=403, detail="Not authorized to link this pool order to freight")

    cargo_kg = round(payload.cargo_qty_quintal * 100.0, 2)
    existing_bookings = db.query(VehicleBooking).filter(VehicleBooking.vehicle_id == vehicle_id).all()
    used_kg = sum(b.cargo_qty_kg for b in existing_bookings)
    if payload.load_mode == "full" and existing_bookings:
        raise HTTPException(status_code=400, detail="Vehicle already has shared cargo; select shared load or another vehicle")
    if used_kg + cargo_kg > vehicle.capacity_kg:
        raise HTTPException(
            status_code=400,
            detail=f"Exceeds vehicle capacity ({(vehicle.capacity_kg - used_kg)/100:g} quintal left)",
        )

    total_trip_fare = round(max(350.0, payload.distance_km * vehicle.rate_per_km), 2)
    existing_qtl_kms = sum(b.quintal_km for b in existing_bookings)
    allocated_fare, share_ratio, qtl_km = compute_quintal_km_fare_split(
        total_trip_fare=total_trip_fare,
        new_cargo_kg=cargo_kg,
        new_distance_km=payload.distance_km,
        existing_quintal_kms=existing_qtl_kms,
    )
    if payload.load_mode == "full":
        allocated_fare = total_trip_fare
        share_ratio = 1.0

    # Re-allocate existing shared bookings proportionally when a new co-shipper joins
    if existing_bookings:
        new_total_qtl_km = existing_qtl_kms + qtl_km
        for eb in existing_bookings:
            eb.fare_share_ratio = round(eb.quintal_km / new_total_qtl_km, 4)
            eb.allocated_fare = round(total_trip_fare * eb.fare_share_ratio, 2)

    booking = VehicleBooking(
        vehicle_id=vehicle.id,
        deal_id=payload.deal_id,
        pool_order_id=payload.pool_order_id,
        shipper_id=current_user.id,
        load_mode=payload.load_mode,
        cargo_qty_kg=cargo_kg,
        distance_km=payload.distance_km,
        quintal_km=qtl_km,
        allocated_fare=allocated_fare,
        fare_share_ratio=share_ratio,
        wait_status="scheduled",
    )
    if payload.load_mode == "full" or (used_kg + cargo_kg >= vehicle.capacity_kg):
        vehicle.status = "booked"

    db.add(booking)
    db.commit()
    db.refresh(booking)
    return VehicleBookingOut.model_validate(booking)


@router.get("/bookings/my", response_model=List[VehicleBookingOut])
def list_my_vehicle_bookings(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List freight bookings created by user or assigned to user's vehicles."""
    my_vehicle_ids = [v.id for v in db.query(Vehicle).filter(Vehicle.owner_id == current_user.id).all()]
    q = db.query(VehicleBooking).filter(
        (VehicleBooking.shipper_id == current_user.id)
        | (VehicleBooking.vehicle_id.in_(my_vehicle_ids or ["__none__"]))
    )
    return [VehicleBookingOut.model_validate(b) for b in q.order_by(VehicleBooking.created_at.desc()).all()]


@router.post("/bookings/{booking_id}/loading-check", response_model=VehicleBookingOut)
def record_loading_point_check(
    booking_id: str,
    payload: LoadingQualityCheckRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record buyer loading-point quality check and actual weighment inside the booking & deal."""
    booking = db.query(VehicleBooking).filter(VehicleBooking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Vehicle booking not found")
    vehicle = db.query(Vehicle).filter(Vehicle.id == booking.vehicle_id).first()
    allowed_ids = {booking.shipper_id}
    if vehicle:
        allowed_ids.add(vehicle.owner_id)
    if booking.deal_id:
        deal = db.query(Deal).filter(Deal.id == booking.deal_id).first()
        if deal:
            allowed_ids.update({deal.buyer_id, deal.seller_id})
    if current_user.role != "admin" and current_user.id not in allowed_ids:
        raise HTTPException(status_code=403, detail="Not authorized to verify loading on this booking")

    booking.buyer_loading_quality_ok = payload.quality_ok
    booking.loading_measured_kg = round(payload.measured_qty_kg, 2)
    booking.loading_notes = payload.notes
    booking.wait_status = "loaded"

    if booking.deal_id:
        lg = db.query(Logistics).filter(Logistics.deal_id == booking.deal_id).first()
        if lg:
            lg.buyer_loading_quality_ok = payload.quality_ok
            lg.loading_measured_kg = round(payload.measured_qty_kg, 2)
            lg.loading_checked_at = datetime.now(timezone.utc)
            if lg.delivery_status == "pickup_scheduled":
                lg.delivery_status = "picked_up"

    db.commit()
    db.refresh(booking)
    return VehicleBookingOut.model_validate(booking)


@router.post("/bookings/{booking_id}/wait-reschedule", response_model=VehicleBookingOut)
def update_wait_or_reschedule(
    booking_id: str,
    payload: LogisticsRescheduleRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Apply pickup wait-time rule or reschedule delivery cleanly."""
    booking = db.query(VehicleBooking).filter(VehicleBooking.id == booking_id).first()
    if not booking:
        raise HTTPException(status_code=404, detail="Vehicle booking not found")
    vehicle = db.query(Vehicle).filter(Vehicle.id == booking.vehicle_id).first()
    allowed_ids = {booking.shipper_id}
    if vehicle:
        allowed_ids.add(vehicle.owner_id)
    if current_user.role != "admin" and current_user.id not in allowed_ids:
        raise HTTPException(status_code=403, detail="Not authorized to update wait status on this booking")

    booking.wait_status = payload.wait_status
    booking.reschedule_reason = payload.reason.strip()
    if booking.deal_id:
        lg = db.query(Logistics).filter(Logistics.deal_id == booking.deal_id).first()
        if lg:
            lg.reschedule_reason = payload.reason.strip()
            lg.updated_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(booking)
    return VehicleBookingOut.model_validate(booking)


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
