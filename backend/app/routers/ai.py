from fastapi import APIRouter

from app.schemas.ai import (
    TranslateRequest,
    TranslateResponse,
    VoiceListingParseRequest,
    VoiceListingParseResponse,
)
from app.services.ai_advisor import parse_voice_listing, translate_text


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
