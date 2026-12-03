from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.listing import ListingOut
from app.schemas.user import UserPublic


class ChatCreateRequest(BaseModel):
    listing_id: str


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    chat_id: str
    sender_id: str
    message_type: str
    content: str
    source_lang: str
    media_url: Optional[str] = None
    media_type: Optional[str] = None
    offer_qty_kg: Optional[float] = None
    offer_price_per_kg: Optional[float] = None
    offer_status: Optional[str] = None
    created_at: datetime


class ChatDetailOut(BaseModel):
    chat_id: str
    listing: ListingOut
    other_user: UserPublic
    messages: List[MessageOut]


class ChatSummaryOut(BaseModel):
    chat_id: str
    listing_id: str
    crop_name: str
    other_user: UserPublic
    last_message_at: datetime
    last_message: Optional[str] = None


class OfferActionRequest(BaseModel):
    action: Literal["accepted", "rejected"]


class CallRequestPayload(BaseModel):
    note: Optional[str] = None


class DealCreateRequest(BaseModel):
    chat_id: str
    listing_id: str
    agreed_qty_kg: float = Field(..., gt=0)
    agreed_price_per_kg: float = Field(..., gt=0)


class DealOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    listing_id: str
    chat_id: str
    buyer_id: str
    seller_id: str
    agreed_qty_kg: float
    agreed_price_per_kg: float
    total_amount: float
    escrow_status: str
    payment_protection_status: str = "protected_sandbox_held"
    deal_status: str
    workflow_state: str = "ACCEPTED"
    current_version_no: int = 1
    buyer_confirmed: bool = True
    seller_confirmed: bool = True
    share_phone_after_accept: bool = False
    is_rated: bool
    created_at: datetime


class DealVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    deal_id: str
    version_no: int
    proposed_by: str
    qty_kg: float
    price_per_kg: float
    pickup_location: Optional[str] = None
    delivery_date: Optional[str] = None
    terms_json: str = "{}"
    created_at: datetime


class DealEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    deal_id: str
    actor_id: str
    from_state: Optional[str] = None
    to_state: str
    note: Optional[str] = None
    created_at: datetime


class DealDetailOut(DealOut):
    versions: List[DealVersionOut] = Field(default_factory=list)
    events: List[DealEventOut] = Field(default_factory=list)
    partner_phone_revealed: Optional[str] = None
    is_sandbox_payment: bool = True


class DealDraftRequest(BaseModel):
    chat_id: str
    listing_id: str
    qty_kg: float = Field(..., gt=0)
    price_per_kg: float = Field(..., gt=0)
    pickup_location: Optional[str] = Field(default=None, max_length=300)
    delivery_date: Optional[str] = Field(default=None, max_length=20)
    share_phone_after_accept: bool = True
    submit_immediately: bool = True
    note: Optional[str] = Field(default=None, max_length=300)


class DealTransitionRequest(BaseModel):
    action: Literal[
        "offer",
        "counter",
        "accept",
        "start_delivery",
        "mark_delivered",
        "mark_paid",
        "close",
        "cancel",
        "dispute",
    ]
    qty_kg: Optional[float] = Field(default=None, gt=0)
    price_per_kg: Optional[float] = Field(default=None, gt=0)
    pickup_location: Optional[str] = Field(default=None, max_length=300)
    delivery_date: Optional[str] = Field(default=None, max_length=20)
    share_phone_after_accept: Optional[bool] = None
    note: Optional[str] = Field(default=None, max_length=300)


class LogisticsEstimateRequest(BaseModel):
    deal_id: str
    vehicle_type: Literal["auto", "tata_ace", "mini_truck", "tractor_trolley"]
    cost_payer: Literal["buyer", "seller", "split_50_50"] = "buyer"


class LogisticsEstimateResponse(BaseModel):
    distance_km: float
    vehicle_type: str
    estimated_cost: float
    cost_payer: str


class LogisticsBookRequest(BaseModel):
    deal_id: str
    vehicle_type: Literal["auto", "tata_ace", "mini_truck", "tractor_trolley"]
    cost_payer: Literal["buyer", "seller", "split_50_50"] = "buyer"


class LogisticsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    deal_id: str
    vehicle_id: Optional[str] = None
    pickup_address: str
    drop_address: str
    distance_km: float
    vehicle_type: str
    load_mode: str = "full"
    transport_cost: float
    fare_share_ratio: float = 1.0
    cost_payer: str
    delivery_status: str
    buyer_loading_quality_ok: Optional[bool] = None
    loading_measured_kg: Optional[float] = None
    wait_minutes_limit: int = 90
    reschedule_reason: Optional[str] = None
    updated_at: datetime


class VehicleCreateRequest(BaseModel):
    vehicle_type: Literal["auto", "tata_ace", "mini_truck", "tractor_trolley"]
    vehicle_number: Optional[str] = Field(default=None, max_length=40)
    capacity_quintal: float = Field(..., gt=0, le=500)
    route_from_district: str = Field(..., min_length=2, max_length=100)
    route_to_district: str = Field(..., min_length=2, max_length=100)
    available_date: str = Field(..., min_length=8, max_length=20)
    rate_per_km: float = Field(..., gt=0, le=500)
    allow_shared_load: bool = True
    wait_minutes_limit: int = Field(default=90, ge=15, le=360)


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    owner_id: str
    owner_name: Optional[str] = None
    vehicle_type: str
    vehicle_number: Optional[str] = None
    capacity_kg: float
    route_from_district: str
    route_to_district: str
    available_date: str
    rate_per_km: float
    allow_shared_load: bool
    wait_minutes_limit: int
    status: str
    created_at: datetime


class VehicleBookRequest(BaseModel):
    cargo_qty_quintal: float = Field(..., gt=0, le=500)
    distance_km: float = Field(..., gt=0, le=2000)
    load_mode: Literal["full", "shared"] = "shared"
    deal_id: Optional[str] = None
    pool_order_id: Optional[str] = None


class VehicleBookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    vehicle_id: str
    deal_id: Optional[str] = None
    pool_order_id: Optional[str] = None
    shipper_id: str
    load_mode: str
    cargo_qty_kg: float
    distance_km: float
    quintal_km: float
    allocated_fare: float
    fare_share_ratio: float
    buyer_loading_quality_ok: Optional[bool] = None
    loading_measured_kg: Optional[float] = None
    loading_notes: Optional[str] = None
    wait_status: str
    reschedule_reason: Optional[str] = None
    created_at: datetime


class LoadingQualityCheckRequest(BaseModel):
    quality_ok: bool
    measured_qty_kg: float = Field(..., gt=0)
    notes: Optional[str] = Field(default=None, max_length=300)


class LogisticsRescheduleRequest(BaseModel):
    wait_status: Literal["waiting", "rescheduled", "loaded"] = "rescheduled"
    reason: str = Field(..., min_length=4, max_length=300)


class LogisticsStatusUpdateRequest(BaseModel):
    delivery_status: Literal["pickup_scheduled", "picked_up", "in_transit", "delivered"]


class RatingCreateRequest(BaseModel):
    deal_id: str
    stars: int = Field(..., ge=1, le=5)
    review_text: Optional[str] = Field(default=None, max_length=1000)


class RatingCreateResponse(BaseModel):
    rating_id: str
    seller_avg_rating: float
    seller_trust_score: int
