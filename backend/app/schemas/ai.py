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
