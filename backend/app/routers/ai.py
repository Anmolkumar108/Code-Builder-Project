from typing import Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user, get_optional_current_user
from app.models.user import User
from app.schemas.ai import (
    CopilotChatRequest,
    CopilotChatResponse,
    TranslateRequest,
    TranslateResponse,
    VoiceListingParseRequest,
    VoiceListingParseResponse,
)
from app.services.ai_advisor import parse_voice_listing, resolve_mandi_reference, translate_text
from app.services.ai_copilot import handle_copilot_turn
from app.services.crop_visuals import resolve_default_crop_photo
from app.services.storage import save_public_media


router = APIRouter(prefix="/api/ai", tags=["ai"])


@router.post("/parse-voice-listing", response_model=VoiceListingParseResponse)
def parse_voice_to_listing(payload: VoiceListingParseRequest):
    """Parse spoken farmer transcript into structured crop, quantity, unit, and price."""
    result = parse_voice_listing(payload.transcript, language=payload.language)
    return VoiceListingParseResponse(**result)


@router.post("/translate", response_model=TranslateResponse)
def translate_chat_message(payload: TranslateRequest):
    """Translate chat messages across supported Indian languages."""
    translated = translate_text(payload.text, target_lang=payload.target_lang)
    return TranslateResponse(translated_text=translated, target_lang=payload.target_lang.lower())


@router.get("/crop-preview")
def get_crop_auto_preview(
    crop: str = Query(..., min_length=1),
    category: Optional[str] = Query(default=None),
):
    """Return an auto-matched visual crop photo URL as soon as seller types crop name."""
    inferred_cat, _, _ = resolve_mandi_reference(crop)
    cat = category or inferred_cat
    url = resolve_default_crop_photo(crop, cat)
    return {"crop_name": crop.strip(), "category": cat, "photo_url": url}


@router.post("/upload-photo")
async def upload_copilot_photo(
    photo: UploadFile = File(...),
    _current_user: User = Depends(get_current_user),
):
    """Upload a crop or evidence photo from Sahayak AI Assistant for auto-listing."""
    url = await save_public_media(photo, prefix="crop")
    return {"photo_url": url}


@router.post("/copilot", response_model=CopilotChatResponse)
def run_ai_copilot(
    payload: CopilotChatRequest,
    current_user: Optional[User] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
):
    """Unified multi-turn voice/text/photo Sahayak AI copilot across all KisanSetu screens."""
    return handle_copilot_turn(req=payload, current_user=current_user, db=db)
