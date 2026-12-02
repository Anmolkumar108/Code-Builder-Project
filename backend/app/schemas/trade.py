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
    deal_status: str
    is_rated: bool
    created_at: datetime


class LogisticsEstimateRequest(BaseModel):
    deal_id: str
    vehicle_type: Literal["auto", "tata_ace", "mini_truck"]
    cost_payer: Literal["buyer", "seller", "split_50_50"] = "buyer"


class LogisticsEstimateResponse(BaseModel):
    distance_km: float
    vehicle_type: str
    estimated_cost: float
    cost_payer: str


class LogisticsBookRequest(BaseModel):
    deal_id: str
    vehicle_type: Literal["auto", "tata_ace", "mini_truck"]
    cost_payer: Literal["buyer", "seller", "split_50_50"] = "buyer"


class LogisticsOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    deal_id: str
    pickup_address: str
    drop_address: str
    distance_km: float
    vehicle_type: str
    transport_cost: float
    cost_payer: str
    delivery_status: str
    updated_at: datetime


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
