from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.schemas.ai import PriceSuggestionOut
from app.services.ai_advisor import suggest_crop_price


router = APIRouter(prefix="/api/prices", tags=["prices"])


@router.get("/suggest", response_model=PriceSuggestionOut)
def get_fair_price_suggestion(
    crop: str = Query(..., min_length=1),
    district: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Return AI Fair Price Advisor recommendation and live mandi benchmark."""
    return suggest_crop_price(crop=crop, district=district, db=db)
