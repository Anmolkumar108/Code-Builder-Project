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
    display_unit: str
    price_per_kg: float
    price_per_quintal: float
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
    min_order: float = Field(default=10.0, gt=0)
    min_order_unit: Literal["kg", "quintal"] = "kg"
    harvest_date: Optional[str] = None
    available_from: Optional[str] = None
    description: Optional[str] = None
    photos: List[str] = Field(default_factory=list)


class UserPublicProfileResponse(BaseModel):
    user: UserPublic
    recent_listings: List[ListingOut]
    past_deals_summary: List[PastDealSummary]
    reviews: List[PublicReviewOut]
