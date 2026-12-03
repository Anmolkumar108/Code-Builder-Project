from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import build_user_me
from app.models.pooling import AuditLog
from app.models.user import User, UserKycPrivate
from app.services.admin_security import extract_device_telemetry
import json
from app.schemas.user import (
    ALLOWED_LANGUAGES,
    AuthResponse,
    ForgotPasswordResetRequest,
    LoginRequest,
    RegisterRequest,
    SendOtpRequest,
    SendOtpResponse,
    VerifyOtpRequest,
    VerifyOtpResponse,
)
from app.services.aadhaar_ocr import verify_aadhaar_card_image
from app.services.otp_service import (
    consume_verified_otp_token,
    create_and_send_otp,
    normalize_otp_identifier,
    verify_otp_code,
)
from app.services.pricing_units import compute_trust_score
from app.services.security import (
    create_access_token,
    hash_aadhaar,
    hash_password,
    hash_phone_login,
    is_valid_aadhaar_verhoeff,
    is_valid_indian_phone,
    mask_aadhaar,
    normalize_phone,
    validate_strong_password,
    verify_password,
)
from app.services.storage import (
    _read_validated_image,
    save_private_kyc_bytes,
    save_public_media,
)


router = APIRouter(prefix="/api/auth", tags=["auth"])


def _parse_optional_float(value) -> Optional[float]:
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid coordinate value")


@router.post("/send-otp", response_model=SendOtpResponse)
def send_otp(payload: SendOtpRequest, db: Session = Depends(get_db)):
    """Send mandatory 6-digit OTP to mobile or Gmail for registration or password reset."""
    norm_id = normalize_otp_identifier(payload.identifier, payload.channel)

    if payload.purpose == "register":
        if payload.channel == "email" and db.query(User).filter(User.email == norm_id).first():
            raise HTTPException(status_code=400, detail="Email is already registered")
        if payload.channel == "phone" and db.query(User).filter(User.phone_login_hash == hash_phone_login(norm_id)).first():
            raise HTTPException(status_code=400, detail="Mobile number is already registered")
    else:
        existing = (
            db.query(User).filter(User.email == norm_id).first()
            if payload.channel == "email"
            else db.query(User).filter(User.phone_login_hash == hash_phone_login(norm_id)).first()
        )
        if not existing:
            raise HTTPException(status_code=404, detail="No account found with this mobile/email")

    norm_id, demo_otp, delivered_via = create_and_send_otp(
        db=db,
        identifier=norm_id,
        channel=payload.channel,
        purpose=payload.purpose,
    )
    return SendOtpResponse(
        sent=True,
        identifier=norm_id,
        channel=payload.channel,
        expires_in_seconds=300,
        delivered_via=delivered_via,
        demo_otp=demo_otp,
    )


@router.post("/verify-otp", response_model=VerifyOtpResponse)
def verify_otp(payload: VerifyOtpRequest, db: Session = Depends(get_db)):
    """Verify 6-digit OTP and return a single-use otp_token."""
    otp_token = verify_otp_code(
        db=db,
        identifier=payload.identifier,
        channel=payload.channel,
        purpose=payload.purpose,
        otp=payload.otp,
    )
    return VerifyOtpResponse(verified=True, otp_token=otp_token)


@router.post("/forgot-password/reset")
def reset_password_with_otp(payload: ForgotPasswordResetRequest, db: Session = Depends(get_db)):
    """Reset password after verifying OTP and enforcing strong password rules."""
    norm_id = normalize_otp_identifier(payload.identifier, payload.channel)
    pw_err = validate_strong_password(payload.new_password)
    if pw_err:
        raise HTTPException(status_code=400, detail=pw_err)

    user = (
        db.query(User).filter(User.email == norm_id).first()
        if payload.channel == "email"
        else db.query(User).filter(User.phone_login_hash == hash_phone_login(norm_id)).first()
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    consume_verified_otp_token(
        db=db,
        identifier=norm_id,
        purpose="reset_password",
        otp_token=payload.otp_token,
    )
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    return {"reset": True, "message": "Password changed successfully. Please login with your new password."}


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register_user(request: Request, db: Session = Depends(get_db)):
    """Register a user with mandatory OTP, 10-digit mobile check, strong password, and Aadhaar OCR."""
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
            "otp_token": form.get("otp_token"),
            "village": form.get("village") or None,
            "address_line": form.get("address_line"),
            "district": form.get("district"),
            "state": form.get("state"),
            "pincode": form.get("pincode") or None,
            "latitude": _parse_optional_float(form.get("latitude")),
            "longitude": _parse_optional_float(form.get("longitude")),
            "aadhaar_number": form.get("aadhaar_number") or None,
            "dpdp_consent": str(form.get("dpdp_consent") or "true").lower() in {"true", "1", "yes"},
        }
        try:
            payload = RegisterRequest(**raw)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        data = payload.model_dump()

    pw_err = validate_strong_password(data["password"])
    if pw_err:
        raise HTTPException(status_code=400, detail=pw_err)

    email = data["email"].strip().lower() if data.get("email") else None
    phone = data["phone"].strip() if data.get("phone") else None

    if not email and not phone:
        raise HTTPException(status_code=400, detail="Either email or 10-digit mobile number is required")
    if email and phone:
        raise HTTPException(status_code=400, detail="Please register with either Mobile OR Email, not both")

    if phone and not is_valid_indian_phone(phone):
        raise HTTPException(status_code=400, detail="Mobile number must be exactly 10 digits")

    preferred_lang = (data.get("preferred_language") or "hi").strip().lower()
    if preferred_lang not in ALLOWED_LANGUAGES:
        raise HTTPException(status_code=400, detail=f"Unsupported language: {preferred_lang}")

    if email and db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=400, detail="Email is already registered")

    norm_phone = normalize_phone(phone) if phone else None
    phone_hash = hash_phone_login(norm_phone) if norm_phone else None
    if phone_hash and db.query(User).filter(User.phone_login_hash == phone_hash).first():
        raise HTTPException(status_code=400, detail="Phone number is already registered")

    # Enforce mandatory OTP verification for the chosen contact
    otp_identifier = email if email else norm_phone
    consume_verified_otp_token(
        db=db,
        identifier=otp_identifier,
        purpose="register",
        otp_token=data["otp_token"],
    )

    aadhaar_number = data.get("aadhaar_number")
    aadhaar_digest: Optional[str] = None
    aadhaar_masked: Optional[str] = None
    aadhaar_photo_bytes: Optional[bytes] = None
    is_verified = False
    kyc_status = "not_submitted"
    kyc_notes: Optional[str] = None

    if aadhaar_number:
        if not is_valid_aadhaar_verhoeff(aadhaar_number):
            raise HTTPException(status_code=400, detail="Invalid 12-digit Aadhaar number (Verhoeff check failed)")
        aadhaar_digest = hash_aadhaar(aadhaar_number)
        if db.query(UserKycPrivate).filter(UserKycPrivate.aadhaar_hash == aadhaar_digest).first():
            raise HTTPException(status_code=400, detail="Aadhaar number is already linked to another account")
        if aadhaar_photo is None:
            raise HTTPException(status_code=400, detail="Aadhaar card photo is mandatory when submitting Aadhaar number")

        aadhaar_photo_bytes = await _read_validated_image(aadhaar_photo)
        ocr_res = verify_aadhaar_card_image(aadhaar_photo_bytes, aadhaar_number)
        aadhaar_masked = mask_aadhaar(aadhaar_number)
        is_verified = True
        kyc_status = "verified"
        kyc_notes = ocr_res.get("ocr_summary")

    photo_url: Optional[str] = None
    if profile_photo is not None:
        photo_url = await save_public_media(profile_photo, prefix="avatar")

    telemetry = extract_device_telemetry(request)
    eff_tier = "photo_kyc" if is_verified else "phone"
    initial_t_score = compute_trust_score(
        is_aadhaar_verified=is_verified,
        total_deals=0,
        avg_rating=0.0,
        rating_count=0,
        has_location_profile=True,
        verification_tier=eff_tier,
    )

    user = User(
        name=data["name"].strip(),
        email=email,
        phone_login_hash=phone_hash,
        password_hash=hash_password(data["password"]),
        role=data["role"],
        preferred_language=preferred_lang,
        photo_url=photo_url,
        village=data.get("village").strip() if data.get("village") else None,
        address_line=data["address_line"].strip(),
        district=data["district"].strip(),
        state=data["state"].strip(),
        pincode=data.get("pincode"),
        latitude=data.get("latitude"),
        longitude=data.get("longitude"),
        is_aadhaar_verified=is_verified,
        verification_tier=eff_tier,
        dpdp_consent_at=datetime.now(timezone.utc) if data.get("dpdp_consent", True) else None,
        is_active=True,
        trust_score=initial_t_score,
        buyer_trust_score=initial_t_score,
        seller_trust_score=initial_t_score,
        registration_ip=telemetry["ip"],
        last_login_ip=telemetry["ip"],
        device_type=telemetry["device_type"],
        device_model=telemetry["device_model"],
        device_os=telemetry["device_os"],
        device_browser=telemetry["device_browser"],
        user_agent_raw=telemetry["user_agent_raw"],
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()

    kyc_photo_path: Optional[str] = None
    if aadhaar_photo_bytes is not None and aadhaar_photo is not None:
        kyc_photo_path = save_private_kyc_bytes(aadhaar_photo_bytes, aadhaar_photo.filename, user.id)

    kyc_record = UserKycPrivate(
        user_id=user.id,
        phone_private=norm_phone,
        masked_aadhaar=aadhaar_masked,
        aadhaar_hash=aadhaar_digest,
        aadhaar_photo_path=kyc_photo_path,
        kyc_status=kyc_status,
        kyc_notes=kyc_notes,
        verified_at=datetime.now(timezone.utc) if is_verified else None,
    )
    db.add(kyc_record)
    db.add(
        AuditLog(
            actor_id=user.id,
            actor_role=user.role,
            action="user_registered",
            entity_type="user",
            entity_id=user.id,
            details_json=json.dumps({
                "name": user.name,
                "ip": telemetry["ip"],
                "device_type": telemetry["device_type"],
                "device_model": telemetry["device_model"],
                "device_os": telemetry["device_os"],
                "device_browser": telemetry["device_browser"],
                "kyc_status": kyc_status,
            }),
        )
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user=build_user_me(user, db))


_FAILED_LOGIN_ATTEMPTS: Dict[str, List[datetime]] = defaultdict(list)
_LOGIN_WINDOW_MINUTES = 5
_LOGIN_MAX_FAILS = 10


def _login_throttle_key(request: Request, identifier: str) -> str:
    ip = request.client.host if request.client else "unknown"
    return f"{ip}:{identifier.strip().lower()}"


def _check_login_throttle(key: str) -> None:
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(minutes=_LOGIN_WINDOW_MINUTES)
    attempts = [t for t in _FAILED_LOGIN_ATTEMPTS.get(key, []) if t > cutoff]
    _FAILED_LOGIN_ATTEMPTS[key] = attempts
    if len(attempts) >= _LOGIN_MAX_FAILS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed login attempts. Please wait 5 minutes or use Forgot Password.",
        )


@router.post("/login", response_model=AuthResponse)
def login_user(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    """Authenticate using email or 10-digit phone number + password."""
    identifier = payload.identifier.strip()
    throttle_key = _login_throttle_key(request, identifier)
    _check_login_throttle(throttle_key)

    user: Optional[User] = None

    if "@" in identifier:
        user = db.query(User).filter(User.email == identifier.lower()).first()
    else:
        phone_hash = hash_phone_login(identifier)
        user = db.query(User).filter(User.phone_login_hash == phone_hash).first()

    if not user or not verify_password(payload.password, user.password_hash):
        _FAILED_LOGIN_ATTEMPTS[throttle_key].append(datetime.now(timezone.utc))
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Contact KisanSetu Admin.",
        )

    _FAILED_LOGIN_ATTEMPTS.pop(throttle_key, None)

    telemetry = extract_device_telemetry(request)
    user.last_login_ip = telemetry["ip"]
    user.device_type = telemetry["device_type"]
    user.device_model = telemetry["device_model"]
    user.device_os = telemetry["device_os"]
    user.device_browser = telemetry["device_browser"]
    user.user_agent_raw = telemetry["user_agent_raw"]
    user.last_login_at = datetime.now(timezone.utc)
    if not user.registration_ip:
        user.registration_ip = telemetry["ip"]
    db.commit()

    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user=build_user_me(user, db))
