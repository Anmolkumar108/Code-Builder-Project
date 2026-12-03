from datetime import datetime, timezone
import json
from typing import Optional

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.listing import Listing
from app.models.user import User, UserKycPrivate
from app.schemas.listing import ListingOut
from app.schemas.user import UserMe, UserPublic
from app.services.admin_security import decode_admin_portal_token, enforce_admin_ip_allowlist, is_admin_jti_revoked
from app.services.crop_visuals import resolve_default_crop_photo
from app.services.geo_logistics import haversine_km
from app.services.pricing_units import compute_transparent_pricing, per_kg_to_per_quintal
from app.services.security import decode_access_token, mask_phone


bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve authenticated user from Bearer JWT token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    user_id = decode_access_token(credentials.credentials)
    if not user_id:
        admin_payload = decode_admin_portal_token(credentials.credentials)
        user_id = admin_payload.get("sub") if admin_payload else None
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        )
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is suspended. Contact KisanSetu Admin.",
        )
    return user


def require_admin(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Restrict endpoint strictly to active Admin users and enforce IP/revocation checks."""
    enforce_admin_ip_allowlist(request)
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin authentication required")

    token = credentials.credentials
    admin_payload = decode_admin_portal_token(token)
    if admin_payload:
        user_id = admin_payload.get("sub")
        jti = admin_payload.get("jti")
        if jti and is_admin_jti_revoked(jti):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin session expired or logged out")
    else:
        user_id = decode_access_token(token)

    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired admin token")

    current_user = db.query(User).filter(User.id == user_id).first()
    if not current_user or not current_user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin account inactive or not found")
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required",
        )
    return current_user


def get_optional_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Resolve active user if Authorization header is present, else return None."""
    if not credentials or not credentials.credentials:
        return None
    user_id = decode_access_token(credentials.credentials)
    if not user_id:
        return None
    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        return None
    return user


def build_user_public(user: User) -> UserPublic:
    """Serialize strictly public user fields without touching private KYC data."""
    eff_tier = getattr(user, "verification_tier", None) or (
        "photo_kyc" if user.is_aadhaar_verified else "phone"
    )
    return UserPublic(
        id=user.id,
        name=user.name,
        role=user.role,
        preferred_language=user.preferred_language,
        photo_url=user.photo_url,
        village=getattr(user, "village", None),
        address_line=user.address_line,
        district=user.district,
        state=user.state,
        pincode=user.pincode,
        latitude=user.latitude,
        longitude=user.longitude,
        is_aadhaar_verified=user.is_aadhaar_verified,
        verification_tier=eff_tier,
        trust_score=user.trust_score,
        buyer_trust_score=int(getattr(user, "buyer_trust_score", None) or user.trust_score or 50),
        seller_trust_score=int(getattr(user, "seller_trust_score", None) or user.trust_score or 50),
        on_time_count=int(getattr(user, "on_time_count", 0) or 0),
        late_count=int(getattr(user, "late_count", 0) or 0),
        complaint_count=int(getattr(user, "complaint_count", 0) or 0),
        cancellation_count=int(getattr(user, "cancellation_count", 0) or 0),
        dispute_lost_count=int(getattr(user, "dispute_lost_count", 0) or 0),
        avg_rating=round(user.avg_rating, 2),
        rating_count=user.rating_count,
        total_sold_kg=round(user.total_sold_kg, 2),
        total_bought_kg=round(user.total_bought_kg, 2),
        total_deals=user.total_deals,
    )


def build_user_me(user: User, db: Session) -> UserMe:
    """Serialize owner-only UserMe payload by fetching UserKycPrivate explicitly."""
    kyc = db.query(UserKycPrivate).filter(UserKycPrivate.user_id == user.id).first()
    public_data = build_user_public(user).model_dump()
    return UserMe(
        **public_data,
        email=user.email,
        phone_masked=mask_phone(kyc.phone_private) if kyc else None,
        masked_aadhaar=kyc.masked_aadhaar if kyc else None,
        kyc_status=kyc.kyc_status if kyc else ("verified" if user.is_aadhaar_verified else "not_submitted"),
        business_proof_doc=getattr(user, "business_proof_doc", None),
        dpdp_consent_at=getattr(user, "dpdp_consent_at", None),
        is_active=user.is_active,
    )


def build_listing_out(
    listing: Listing,
    ref_lat: Optional[float] = None,
    ref_lng: Optional[float] = None,
) -> ListingOut:
    """Serialize Listing with unit conversions, availability, default photo, and transparent pricing."""
    try:
        photos = json.loads(listing.photos_json or "[]")
        if not isinstance(photos, list):
            photos = []
    except Exception:
        photos = []

    is_legacy_svg = bool(photos) and all(
        str(p).endswith(".svg") and ("/media/crops/" in str(p) or str(p) in {
            "/media/potato.svg",
            "/media/tomato.svg",
            "/media/brinjal.svg",
            "/media/wheat.svg",
            "/media/mango.svg",
            "/media/turmeric.svg",
        })
        for p in photos
    )
    if not photos or is_legacy_svg:
        photos = [resolve_default_crop_photo(listing.crop_name, listing.category)]

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    avail_date = listing.available_from or listing.harvest_date or today_str
    days_until = 0
    availability_status = "available_now"
    try:
        d_avail = datetime.strptime(avail_date[:10], "%Y-%m-%d").date()
        d_today = datetime.strptime(today_str, "%Y-%m-%d").date()
        diff = (d_avail - d_today).days
        if diff > 0:
            availability_status = "upcoming"
            days_until = diff
    except ValueError:
        avail_date = today_str

    middleman_est, farmer_gain_pct, retail_est, buyer_savings_pct = compute_transparent_pricing(
        listing.price_per_kg,
        listing.mandi_ref_price_per_kg,
    )

    distance_km: Optional[float] = None
    if ref_lat is not None and ref_lng is not None and listing.seller is not None:
        distance_km = haversine_km(
            ref_lat,
            ref_lng,
            listing.seller.latitude,
            listing.seller.longitude,
        )

    reserved_kg = float(getattr(listing, "reserved_qty_kg", 0.0) or 0.0)
    committed_kg = float(getattr(listing, "committed_qty_kg", 0.0) or 0.0)
    avail_kg = max(0.0, round(float(listing.quantity_kg) - reserved_kg - committed_kg, 3))
    eff_dist = distance_km if distance_km is not None else 15.0
    freight_per_kg = max(0.8, round((eff_dist * 10.0) / max(min(listing.quantity_kg, 500.0), 100.0), 2))
    loss_per_kg = round(listing.price_per_kg * 0.015, 2)
    fee_per_kg = round(listing.price_per_kg * 0.015, 2)
    landed_per_qtl = round((listing.price_per_kg + freight_per_kg + 0.5 + loss_per_kg + fee_per_kg) * 100.0, 2)

    return ListingOut(
        id=listing.id,
        listing_type=listing.listing_type,
        crop_name=listing.crop_name,
        category=listing.category,
        quality_grade=listing.quality_grade,
        quantity_kg=round(listing.quantity_kg, 3),
        reserved_qty_kg=round(reserved_kg, 3),
        committed_qty_kg=round(committed_kg, 3),
        available_qty_kg=avail_kg,
        display_unit=listing.display_unit,
        price_per_kg=round(listing.price_per_kg, 2),
        price_per_quintal=per_kg_to_per_quintal(listing.price_per_kg),
        min_price_per_kg=round(listing.min_price_per_kg, 2) if getattr(listing, "min_price_per_kg", None) else None,
        landed_est_per_quintal=landed_per_qtl,
        min_order_kg=round(listing.min_order_kg, 3),
        mandi_ref_price_per_kg=round(listing.mandi_ref_price_per_kg, 2),
        middleman_est_price_per_kg=middleman_est,
        farmer_gain_pct=farmer_gain_pct,
        retail_est_price_per_kg=retail_est,
        buyer_savings_pct=buyer_savings_pct,
        harvest_date=listing.harvest_date,
        available_from=avail_date,
        availability_status=availability_status,
        days_until_available=days_until,
        photos=photos,
        photo_geo_lat=getattr(listing, "photo_geo_lat", None),
        photo_geo_lng=getattr(listing, "photo_geo_lng", None),
        report_count=int(getattr(listing, "report_count", 0) or 0),
        description=listing.description,
        distance_km=distance_km,
        status=listing.status,
        created_at=listing.created_at,
        seller=build_user_public(listing.seller),
    )
