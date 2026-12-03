from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field

from app.schemas.user import PastDealSummary, PublicReviewOut, UserPublic


class ListingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    listing_type: str
    crop_name: str
    category: str
    quality_grade: str
    quantity_kg: float
    reserved_qty_kg: float = 0.0
    committed_qty_kg: float = 0.0
    available_qty_kg: float = 0.0
    display_unit: str
    price_per_kg: float
    price_per_quintal: float
    min_price_per_kg: Optional[float] = None
    landed_est_per_quintal: Optional[float] = None
    min_order_kg: float
    mandi_ref_price_per_kg: float
    middleman_est_price_per_kg: float
    farmer_gain_pct: float
    retail_est_price_per_kg: float
    buyer_savings_pct: float
    harvest_date: Optional[str] = None
    available_from: Optional[str] = None
    availability_status: str = "available_now"
    days_until_available: int = 0
    photos: List[str] = Field(default_factory=list)
    photo_geo_lat: Optional[float] = None
    photo_geo_lng: Optional[float] = None
    report_count: int = 0
    description: Optional[str] = None
    distance_km: Optional[float] = None
    status: str
    created_at: Optional[datetime] = None
    seller: UserPublic


class ListingListResponse(BaseModel):
    items: List[ListingOut]


class ListingCreateRequest(BaseModel):
    listing_type: Literal["sell", "buy"] = "sell"
    crop_name: str = Field(..., min_length=2, max_length=120)
    category: Literal["vegetables", "grains", "fruits", "spices", "pulses"]
    quality_grade: Literal["A", "B", "Organic"] = "A"
    quantity: float = Field(..., gt=0)
    unit: Literal["kg", "quintal"] = "kg"
    price: float = Field(..., gt=0)
    price_unit: Literal["kg", "quintal"] = "kg"
    min_price: Optional[float] = Field(default=None, gt=0)
    min_order: float = Field(default=10.0, gt=0)
    min_order_unit: Literal["kg", "quintal"] = "kg"
    harvest_date: Optional[str] = None
    available_from: Optional[str] = None
    description: Optional[str] = None
    photos: List[str] = Field(default_factory=list)
    photo_geo_lat: Optional[float] = None
    photo_geo_lng: Optional[float] = None
    is_live_capture: bool = False


class ListingReportRequest(BaseModel):
    reason: str = Field(..., min_length=4, max_length=300)


class ListingReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    listing_id: str
    reporter_id: str
    reason: str
    status: str
    created_at: datetime


class UserPublicProfileResponse(BaseModel):
    user: UserPublic
    recent_listings: List[ListingOut]
    past_deals_summary: List[PastDealSummary]
    reviews: List[PublicReviewOut]
