from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.db import Base
from app.models.common import generate_uuid, utc_now


class User(Base):
    """Public & account identity table (never stores raw Aadhaar or private phone)."""

    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(120), nullable=False)
    email = Column(String(180), unique=True, nullable=True, index=True)
    phone_login_hash = Column(String(255), unique=True, nullable=True, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="farmer")
    preferred_language = Column(String(10), nullable=False, default="hi")
    photo_url = Column(String(500), nullable=True)

    village = Column(String(120), nullable=True)
    address_line = Column(String(300), nullable=False)
    district = Column(String(100), nullable=False)
    state = Column(String(100), nullable=False)
    pincode = Column(String(12), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)

    is_aadhaar_verified = Column(Boolean, nullable=False, default=False)
    verification_tier = Column(String(24), nullable=False, default="phone")  # phone | photo_kyc | business_fpo
    business_proof_doc = Column(String(500), nullable=True)
    dpdp_consent_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    trust_score = Column(Integer, nullable=False, default=50)
    buyer_trust_score = Column(Integer, nullable=False, default=50)
    seller_trust_score = Column(Integer, nullable=False, default=50)
    on_time_count = Column(Integer, nullable=False, default=0)
    late_count = Column(Integer, nullable=False, default=0)
    complaint_count = Column(Integer, nullable=False, default=0)
    cancellation_count = Column(Integer, nullable=False, default=0)
    dispute_lost_count = Column(Integer, nullable=False, default=0)
    avg_rating = Column(Float, nullable=False, default=0.0)
    rating_count = Column(Integer, nullable=False, default=0)
    total_sold_kg = Column(Float, nullable=False, default=0.0)
    total_bought_kg = Column(Float, nullable=False, default=0.0)
    total_deals = Column(Integer, nullable=False, default=0)

    registration_ip = Column(String(64), nullable=True)
    last_login_ip = Column(String(64), nullable=True)
    device_type = Column(String(32), nullable=True)
    device_model = Column(String(120), nullable=True)
    device_os = Column(String(64), nullable=True)
    device_browser = Column(String(64), nullable=True)
    user_agent_raw = Column(String(400), nullable=True)
    last_login_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    listings = relationship("Listing", back_populates="seller", cascade="all, delete-orphan")


class UserKycPrivate(Base):
    """Strictly private KYC table (owner & auth only; never joined into public payloads)."""

    __tablename__ = "user_kyc_private"

    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    phone_private = Column(String(20), nullable=True)
    masked_aadhaar = Column(String(20), nullable=True)
    aadhaar_hash = Column(String(64), unique=True, nullable=True, index=True)
    aadhaar_photo_path = Column(String(500), nullable=True)
    kyc_status = Column(String(20), nullable=False, default="not_submitted")
    kyc_notes = Column(String(300), nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)


class OtpCode(Base):
    """Short-lived OTP verification records for mandatory registration & password reset."""

    __tablename__ = "otp_codes"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    identifier = Column(String(180), nullable=False, index=True)
    channel = Column(String(16), nullable=False)  # phone | email
    purpose = Column(String(24), nullable=False, index=True)  # register | reset_password
    otp_hash = Column(String(64), nullable=False)
    verified_token = Column(String(64), nullable=True, index=True)
    is_verified = Column(Boolean, nullable=False, default=False)
    is_consumed = Column(Boolean, nullable=False, default=False)
    attempts = Column(Integer, nullable=False, default=0)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
