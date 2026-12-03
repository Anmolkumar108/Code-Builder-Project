from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import build_listing_out, build_user_me, build_user_public, get_current_user
from app.models.listing import Listing
from app.models.trade import Deal, Rating
from app.models.user import User, UserKycPrivate
from app.schemas.listing import UserPublicProfileResponse
from app.schemas.user import (
    ALLOWED_LANGUAGES,
    KycVerifyResponse,
    LanguageUpdateRequest,
    LanguageUpdateResponse,
    PastDealSummary,
    PublicReviewOut,
    UserMe,
)
from app.services.aadhaar_ocr import verify_aadhaar_card_image
from app.services.pricing_units import compute_trust_score, refresh_user_trust_scores
from app.services.security import hash_aadhaar, is_valid_aadhaar_verhoeff, mask_aadhaar
from app.services.storage import _read_validated_image, save_private_kyc_bytes, save_public_media


router = APIRouter(prefix="/api/users", tags=["users"])


@router.get("/me", response_model=UserMe)
def get_my_profile(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return private owner profile (including masked phone/Aadhaar) for Own ID card."""
    return build_user_me(current_user, db)


@router.post("/me/kyc", response_model=KycVerifyResponse)
async def submit_my_kyc(
    aadhaar_number: str = Form(...),
    aadhaar_photo: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Verify 12-digit Aadhaar via Verhoeff checksum + OCR card check and store privately."""
    if not is_valid_aadhaar_verhoeff(aadhaar_number):
        raise HTTPException(status_code=400, detail="Invalid 12-digit Aadhaar number (Verhoeff check failed)")

    aadhaar_digest = hash_aadhaar(aadhaar_number)
    existing_other = (
        db.query(UserKycPrivate)
        .filter(
            UserKycPrivate.aadhaar_hash == aadhaar_digest,
            UserKycPrivate.user_id != current_user.id,
        )
        .first()
    )
    if existing_other:
        raise HTTPException(status_code=400, detail="Aadhaar number is already verified on another account")

    photo_bytes = await _read_validated_image(aadhaar_photo)
    ocr_res = verify_aadhaar_card_image(photo_bytes, aadhaar_number)

    masked = mask_aadhaar(aadhaar_number)
    kyc = db.query(UserKycPrivate).filter(UserKycPrivate.user_id == current_user.id).first()
    if not kyc:
        kyc = UserKycPrivate(user_id=current_user.id)
        db.add(kyc)

    kyc.aadhaar_photo_path = save_private_kyc_bytes(photo_bytes, aadhaar_photo.filename, current_user.id)
    kyc.masked_aadhaar = masked
    kyc.aadhaar_hash = aadhaar_digest
    kyc.kyc_status = "verified"
    kyc.kyc_notes = ocr_res.get("ocr_summary")
    kyc.verified_at = datetime.now(timezone.utc)

    current_user.is_aadhaar_verified = True
    if getattr(current_user, "verification_tier", "phone") == "phone":
        current_user.verification_tier = "photo_kyc"
    refresh_user_trust_scores(current_user)
    db.commit()
    db.refresh(current_user)

    return KycVerifyResponse(
        is_aadhaar_verified=True,
        masked_aadhaar=masked,
        trust_score=current_user.trust_score,
        kyc_status="verified",
        ocr_summary=ocr_res.get("ocr_summary"),
    )


@router.patch("/me/language", response_model=LanguageUpdateResponse)
def update_my_language(
    payload: LanguageUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update the authenticated user's preferred Indian UI/voice language."""
    lang = payload.preferred_language.strip().lower()
    if lang not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported language code: {lang}")

    current_user.preferred_language = lang
    db.commit()
    return LanguageUpdateResponse(preferred_language=lang)


@router.get("/privacy-notice")
def get_dpdp_privacy_notice():
    """Return bilingual DPDP Act privacy & Sandbox disclosure notice."""
    return {
        "act": "DPDP Act India (Demo Compliance Summary)",
        "is_sandbox": True,
        "hindi_summary": (
            "आपका आधार नंबर, कार्ड या UPI पिन कभी भी सार्वजनिक नहीं किया जाता। "
            "फ़ोन नंबर केवल डील स्वीकार होने और आपकी सहमति के बाद ही डील के दूसरे पक्ष को दिखता है। "
            "भुगतान सुविधा अभी SANDBOX / डेमो मोड में है।"
        ),
        "english_summary": (
            "Your Aadhaar photo, number, card, or UPI PIN are never publicly exposed or stored in payment fields. "
            "Phone numbers stay hidden until a deal is mutually accepted with your consent. "
            "Payment protection currently runs in SANDBOX / Demo mode."
        ),
        "deletion_endpoint": "DELETE /api/users/me",
    }


@router.post("/me/business-proof")
async def upload_business_or_fpo_proof(
    proof_doc: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upgrade account verification tier to business_fpo with private document proof."""
    doc_bytes = await _read_validated_image(proof_doc)
    saved_path = save_private_kyc_bytes(doc_bytes, proof_doc.filename or "fpo_proof.jpg", current_user.id)
    current_user.business_proof_doc = saved_path
    current_user.verification_tier = "business_fpo"
    refresh_user_trust_scores(current_user)
    db.commit()
    db.refresh(current_user)
    return {
        "verification_tier": current_user.verification_tier,
        "trust_score": current_user.trust_score,
        "seller_trust_score": current_user.seller_trust_score,
        "buyer_trust_score": current_user.buyer_trust_score,
    }


@router.delete("/me")
def delete_or_anonymize_my_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """DPDP Act right-to-erasure: scrub private KYC & deactivate listings cleanly."""
    kyc = db.query(UserKycPrivate).filter(UserKycPrivate.user_id == current_user.id).first()
    if kyc:
        kyc.phone_private = None
        kyc.masked_aadhaar = None
        kyc.aadhaar_hash = None
        kyc.aadhaar_photo_path = None
        kyc.kyc_status = "erased_dpdp"
        kyc.kyc_notes = "Erased by user under DPDP request"

    db.query(Listing).filter(Listing.seller_id == current_user.id, Listing.status == "active").update(
        {"status": "paused"}
    )
    current_user.name = f"Deleted User ({current_user.id[:6]})"
    current_user.email = None
    current_user.phone_login_hash = None
    current_user.photo_url = None
    current_user.business_proof_doc = None
    current_user.is_active = False
    db.commit()
    return {"erased": True, "user_id": current_user.id, "dpdp_status": "completed"}


@router.get("/{user_id}/public", response_model=UserPublicProfileResponse)
def get_public_user_profile(user_id: str, db: Session = Depends(get_db)):
    """Return strictly public Trust Profile, active listings, past deals, and reviews."""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    listings = (
        db.query(Listing)
        .filter(Listing.seller_id == user_id, Listing.status == "active")
        .order_by(Listing.created_at.desc())
        .limit(10)
        .all()
    )

    completed_deals = (
        db.query(Deal)
        .filter(Deal.seller_id == user_id, Deal.deal_status == "completed")
        .order_by(Deal.created_at.desc())
        .limit(10)
        .all()
    )

    past_deals_summary = [
        PastDealSummary(
            crop_name=deal.listing.crop_name if deal.listing else "Crop",
            qty_kg=deal.agreed_qty_kg,
            price_per_kg=deal.agreed_price_per_kg,
            completed_at=deal.created_at,
        )
        for deal in completed_deals
    ]

    ratings = (
        db.query(Rating)
        .filter(Rating.seller_id == user_id)
        .order_by(Rating.created_at.desc())
        .limit(20)
        .all()
    )
    reviews = [
        PublicReviewOut(
            buyer_name=rating.buyer.name if rating.buyer else "Verified Buyer",
            stars=rating.stars,
            review_text=rating.review_text,
            created_at=rating.created_at,
        )
        for rating in ratings
    ]

    return UserPublicProfileResponse(
        user=build_user_public(user),
        recent_listings=[build_listing_out(item) for item in listings],
        past_deals_summary=past_deals_summary,
        reviews=reviews,
    )
