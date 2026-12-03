from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


ALLOWED_LANGUAGES = {"en", "hi", "bn", "mr", "te", "ta", "gu", "pa", "kn", "ml", "or", "ur"}


class UserPublic(BaseModel):
    """Strictly public user profile — never exposes phone, Aadhaar, or password hash."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    role: str
    preferred_language: str
    photo_url: Optional[str] = None
    address_line: str
    district: str
    state: str
    village: Optional[str] = None
    pincode: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    is_aadhaar_verified: bool
    verification_tier: str = "phone"
    trust_score: int
    buyer_trust_score: int = 50
    seller_trust_score: int = 50
    on_time_count: int = 0
    late_count: int = 0
    complaint_count: int = 0
    cancellation_count: int = 0
    dispute_lost_count: int = 0
    avg_rating: float
    rating_count: int
    total_sold_kg: float
    total_bought_kg: float
    total_deals: int


class UserMe(UserPublic):
    """Private owner view returned only on /api/users/me and auth endpoints."""

    email: Optional[str] = None
    phone_masked: Optional[str] = None
    masked_aadhaar: Optional[str] = None
    kyc_status: str = "not_submitted"
    business_proof_doc: Optional[str] = None
    dpdp_consent_at: Optional[datetime] = None
    is_active: bool = True


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserMe


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=3)
    password: str = Field(..., min_length=4)


class SendOtpRequest(BaseModel):
    identifier: str = Field(..., min_length=3)
    channel: Literal["phone", "email"]
    purpose: Literal["register", "reset_password"]


class SendOtpResponse(BaseModel):
    sent: bool = True
    identifier: str
    channel: str
    expires_in_seconds: int = 300
    delivered_via: str
    demo_otp: Optional[str] = None


class VerifyOtpRequest(BaseModel):
    identifier: str = Field(..., min_length=3)
    channel: Literal["phone", "email"]
    purpose: Literal["register", "reset_password"]
    otp: str = Field(..., min_length=6, max_length=6)


class VerifyOtpResponse(BaseModel):
    verified: bool = True
    otp_token: str


class ForgotPasswordResetRequest(BaseModel):
    identifier: str = Field(..., min_length=3)
    channel: Literal["phone", "email"]
    otp_token: str = Field(..., min_length=8)
    new_password: str = Field(..., min_length=8, max_length=128)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)
    role: Literal[
        "farmer",
        "fpo",
        "trader",
        "wholesaler",
        "retailer",
        "processor",
        "vehicle_owner",
        "buyer",
        "both",
    ] = "farmer"
    preferred_language: str = "hi"
    email: Optional[str] = None
    phone: Optional[str] = None
    otp_token: str = Field(..., min_length=8)
    village: Optional[str] = Field(default=None, max_length=120)
    address_line: str = Field(..., min_length=2, max_length=300)
    district: str = Field(..., min_length=2, max_length=100)
    state: str = Field(..., min_length=2, max_length=100)
    pincode: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    aadhaar_number: Optional[str] = None
    dpdp_consent: bool = True


class KycVerifyResponse(BaseModel):
    is_aadhaar_verified: bool
    masked_aadhaar: str
    trust_score: int
    kyc_status: str = "verified"
    ocr_summary: Optional[str] = None


class LanguageUpdateRequest(BaseModel):
    preferred_language: str


class LanguageUpdateResponse(BaseModel):
    preferred_language: str


class PastDealSummary(BaseModel):
    crop_name: str
    qty_kg: float
    price_per_kg: float
    completed_at: datetime


class PublicReviewOut(BaseModel):
    buyer_name: str
    stars: int
    review_text: Optional[str] = None
    created_at: datetime
