from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import build_user_me
from app.models.user import User, UserKycPrivate
from app.schemas.user import ALLOWED_LANGUAGES, AuthResponse, LoginRequest, RegisterRequest
from app.services.pricing_units import compute_trust_score
from app.services.security import (
    create_access_token,
    hash_aadhaar,
    hash_password,
    hash_phone_login,
    is_valid_aadhaar_verhoeff,
    mask_aadhaar,
    normalize_phone,
    verify_password,
)
from app.services.storage import save_private_kyc, save_public_media


router = APIRouter(prefix="/api/auth", tags=["auth"])


def _parse_optional_float(value) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid coordinate value")


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_user(request: Request, db: Session = Depends(get_db)):
    """Register a farmer, buyer, or dual-role user via JSON or multipart/form-data."""
    content_type = request.headers.get("content-type", "").lower()
    profile_photo: Optional[UploadFile] = None
    aadhaar_photo: Optional[UploadFile] = None

    if "application/json" in content_type:
        body = await request.json()
        try:
            payload = RegisterRequest(**body)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        data = payload.model_dump()
    else:
        form = await request.form()
        p_file = form.get("profile_photo")
        a_file = form.get("aadhaar_photo")
        if hasattr(p_file, "filename") and p_file.filename:
            profile_photo = p_file
        if hasattr(a_file, "filename") and a_file.filename:
            aadhaar_photo = a_file

        raw = {
            "name": form.get("name"),
            "password": form.get("password"),
            "role": form.get("role") or "farmer",
            "preferred_language": form.get("preferred_language") or "hi",
            "email": form.get("email") or None,
            "phone": form.get("phone") or None,
            "address_line": form.get("address_line"),
            "district": form.get("district"),
            "state": form.get("state"),
            "pincode": form.get("pincode") or None,
            "latitude": _parse_optional_float(form.get("latitude")),
            "longitude": _parse_optional_float(form.get("longitude")),
            "aadhaar_number": form.get("aadhaar_number") or None,
        }
        try:
            payload = RegisterRequest(**raw)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        data = payload.model_dump()

    email = data["email"].strip().lower() if data.get("email") else None
    phone = data["phone"].strip() if data.get("phone") else None

    if not email and not phone:
        raise HTTPException(status_code=400, detail="Either email or phone is required")

    preferred_lang = (data.get("preferred_language") or "hi").strip().lower()
    if preferred_lang not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported language: {preferred_lang}")

    if email and db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    phone_hash = hash_phone_login(phone) if phone else None
    if phone_hash and db.query(User).filter(User.phone_login_hash == phone_hash).first():
        raise HTTPException(status_code=400, detail="Phone number is already registered")

    aadhaar_number = data.get("aadhaar_number")
    aadhaar_digest: Optional[str] = None
    aadhaar_masked: Optional[str] = None
    is_verified = False

    if aadhaar_number:
        if not is_valid_aadhaar_verhoeff(aadhaar_number):
            raise HTTPException(status_code=400, detail="Invalid 12-digit Aadhaar number (Verhoeff check failed)")
        aadhaar_digest = hash_aadhaar(aadhaar_number)
        if db.query(UserKycPrivate).filter(UserKycPrivate.aadhaar_hash == aadhaar_digest).first():
            raise HTTPException(status_code=400, detail="Aadhaar number is already linked to another account")
        aadhaar_masked = mask_aadhaar(aadhaar_number)
        is_verified = True

    photo_url: Optional[str] = None
    if profile_photo is not None:
        photo_url = await save_public_media(profile_photo, prefix="avatar")

    user = User(
        name=data["name"].strip(),
        email=email,
        phone_login_hash=phone_hash,
        password_hash=hash_password(data["password"]),
        role=data["role"],
        preferred_language=preferred_lang,
        photo_url=photo_url,
        address_line=data["address_line"].strip(),
        district=data["district"].strip(),
        state=data["state"].strip(),
        pincode=data.get("pincode"),
        latitude=data.get("latitude"),
        longitude=data.get("longitude"),
        is_aadhaar_verified=is_verified,
        trust_score=compute_trust_score(
            is_aadhaar_verified=is_verified,
            total_deals=0,
            avg_rating=0.0,
            rating_count=0,
            has_location_profile=True,
        ),
    )
    db.add(user)
    db.flush()

    kyc_photo_path: Optional[str] = None
    if aadhaar_photo is not None:
        kyc_photo_path = await save_private_kyc(aadhaar_photo, user.id)

    kyc_record = UserKycPrivate(
        user_id=user.id,
        phone_private=normalize_phone(phone) if phone else None,
        masked_aadhaar=aadhaar_masked,
        aadhaar_hash=aadhaar_digest,
        aadhaar_photo_path=kyc_photo_path,
        verified_at=datetime.now(timezone.utc) if is_verified else None,
    )
    db.add(kyc_record)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user=build_user_me(user, db))


@router.post("/login", response_model=AuthResponse)
def login_user(payload: LoginRequest, db: Session = Depends(get_db)):
    """Authenticate using email or phone number + password."""
    identifier = payload.identifier.strip()
    user: Optional[User] = None

    if "@" in identifier:
        user = db.query(User).filter(User.email == identifier.lower()).first()
    else:
        phone_hash = hash_phone_login(identifier)
        user = db.query(User).filter(User.phone_login_hash == phone_hash).first()

    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )

    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user=build_user_me(user, db))
