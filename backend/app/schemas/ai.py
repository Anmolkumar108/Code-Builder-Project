from typing import Optional
from pydantic import BaseModel, Field


class PriceSuggestionOut(BaseModel):
    crop: str
    mandi_ref_price_per_kg: float
    middleman_est_price_per_kg: float
    suggested_min_price_per_kg: float
    suggested_max_price_per_kg: float
    demand_trend: str
    advisory: str


class VoiceListingParseRequest(BaseModel):
    transcript: str = Field(..., min_length=1)
    language: str = "hi"


class VoiceListingParseResponse(BaseModel):
    crop_name: str
    category: str
    quantity: Optional[float] = None
    unit: str = "kg"
    price: Optional[float] = None
    price_unit: str = "kg"
    confidence: float


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1)
    target_lang: str = Field(..., min_length=2, max_length=10)


class TranslateResponse(BaseModel):
    translated_text: str
    target_lang: str


class CopilotDraftState(BaseModel):
    intent: Optional[str] = None
    crop_name: Optional[str] = None
    category: Optional[str] = None
    quantity: Optional[float] = None
    unit: str = "kg"
    price: Optional[float] = None
    price_unit: str = "kg"
    harvest_date: Optional[str] = None
    quality_grade: str = "A"
    delivery_district: Optional[str] = None
    photos: list[str] = Field(default_factory=list)
    awaiting_field: Optional[str] = None
    confirmed: bool = False


class CopilotActionCard(BaseModel):
    title: str
    subtitle: str
    href: str
    badge: Optional[str] = None
    photo_url: Optional[str] = None
    action_type: str = "link"  # link | navigate | execute_sell | execute_pool | accept_offer
    payload: Optional[dict] = None


class CopilotChatRequest(BaseModel):
    message: str = Field(default="", max_length=2000)
    language: str = Field(default="hi", max_length=12)
    current_path: str = Field(default="/", max_length=120)
    attached_photos: list[str] = Field(default_factory=list)
    draft: Optional[CopilotDraftState] = None


class CopilotChatResponse(BaseModel):
    reply_text: str
    spoken_text: str
    detected_intent: str
    draft: CopilotDraftState
    navigate_to: Optional[str] = None
    action_taken: Optional[str] = None
    cards: list[CopilotActionCard] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    requires_auth: bool = False
    price_warning: Optional[str] = None
