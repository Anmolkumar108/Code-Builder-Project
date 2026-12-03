from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
import smtplib
from typing import Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.models.common import generate_uuid
from app.models.user import OtpCode
from app.services.security import (
    generate_otp_code,
    hash_otp,
    is_valid_indian_phone,
    normalize_phone,
)


def normalize_otp_identifier(identifier: str, channel: str) -> str:
    cleaned = identifier.strip()
    if channel == "phone":
        if not is_valid_indian_phone(cleaned):
            raise HTTPException(
                status_code=400,
                detail="Mobile number must be exactly 10 digits",
            )
        return normalize_phone(cleaned)
    lower = cleaned.lower()
    if "@" not in lower or "." not in lower.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid Gmail / email address")
    return lower


def _send_smtp_email(to_email: str, otp: str, purpose: str) -> bool:
    if not (settings.SMTP_HOST and settings.SMTP_USER and settings.SMTP_PASS):
        return False
    msg = EmailMessage()
    msg["Subject"] = "KisanSetu Verification OTP"
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USER
    msg["To"] = to_email
    action = "account registration" if purpose == "register" else "password reset"
    msg.set_content(
        f"Namaste!\n\nYour KisanSetu 6-digit OTP for {action} is: {otp}\n"
        f"This OTP is valid for 5 minutes. Do not share it with anyone.\n"
    )
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=8) as server:
            server.starttls()
            server.login(settings.SMTP_USER, settings.SMTP_PASS)
            server.send_message(msg)
        return True
    except Exception:
        return False


def create_and_send_otp(
    db: Session,
    identifier: str,
    channel: str,
    purpose: str,
) -> Tuple[str, Optional[str], str]:
    """Generate 6-digit OTP, store hash in DB, and deliver via SMTP or demo preview."""
    norm_id = normalize_otp_identifier(identifier, channel)
    otp = generate_otp_code()
    now = datetime.now(timezone.utc)

    # Invalidate previous unconsumed OTPs for same identifier + purpose
    db.query(OtpCode).filter(
        OtpCode.identifier == norm_id,
        OtpCode.purpose == purpose,
        OtpCode.is_consumed.is_(False),
    ).delete()

    record = OtpCode(
        identifier=norm_id,
        channel=channel,
        purpose=purpose,
        otp_hash=hash_otp(norm_id, purpose, otp),
        expires_at=now + timedelta(minutes=10),
    )
    db.add(record)
    db.commit()

    delivered_via = "demo_inbox"
    if channel == "email" and _send_smtp_email(norm_id, otp, purpose):
        delivered_via = "email_smtp"

    demo_preview = otp if (settings.OTP_DEMO_PREVIEW and delivered_via != "email_smtp") else None
    return norm_id, demo_preview, delivered_via


def verify_otp_code(
    db: Session,
    identifier: str,
    channel: str,
    purpose: str,
    otp: str,
) -> str:
    """Verify 6-digit OTP and issue a single-use verified otp_token."""
    norm_id = normalize_otp_identifier(identifier, channel)
    record = (
        db.query(OtpCode)
        .filter(
            OtpCode.identifier == norm_id,
            OtpCode.purpose == purpose,
            OtpCode.is_verified.is_(False),
            OtpCode.is_consumed.is_(False),
        )
        .order_by(OtpCode.created_at.desc())
        .first()
    )
    if not record:
        raise HTTPException(status_code=400, detail="No active OTP found. Please request a new OTP.")

    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > expires:
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new OTP.")

    if record.attempts >= 5:
        raise HTTPException(status_code=400, detail="Too many wrong OTP attempts. Request a new OTP.")

    if record.otp_hash != hash_otp(norm_id, purpose, otp):
        record.attempts += 1
        db.commit()
        raise HTTPException(status_code=400, detail="Invalid 6-digit OTP")

    token = generate_uuid()
    record.is_verified = True
    record.verified_token = token
    db.commit()
    return token


def consume_verified_otp_token(
    db: Session,
    identifier: str,
    purpose: str,
    otp_token: str,
) -> None:
    """Validate and consume a verified otp_token during registration or password reset."""
    record = (
        db.query(OtpCode)
        .filter(
            OtpCode.identifier == identifier,
            OtpCode.purpose == purpose,
            OtpCode.verified_token == otp_token,
            OtpCode.is_verified.is_(True),
            OtpCode.is_consumed.is_(False),
        )
        .first()
    )
    if not record:
        raise HTTPException(
            status_code=400,
            detail="OTP verification is required before completing this action",
        )
    expires = record.expires_at
    if expires.tzinfo is None:
        expires = expires.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) > expires:
        raise HTTPException(status_code=400, detail="OTP session expired. Please verify OTP again.")
    record.is_consumed = True
