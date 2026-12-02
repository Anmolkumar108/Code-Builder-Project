import json
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import get_db
from app.models.listing import Listing
from app.models.user import User, UserKycPrivate
from app.schemas.listing import ListingOut
from app.schemas.user import UserMe, UserPublic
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


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    """Restrict endpoint strictly to Admin users."""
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
    """Resolve user if Authorization header is present, else return None."""
    if not credentials or not credentials.credentials:
        return None
    user_id = decode_access_token(credentials.credentials)
    if not user_id:
        return None
    return db.query(User).filter(User.id == user_id).first()


def build_user_public(user: User) -> UserPublic:
    """Serialize strictly public user fields without touching private KYC data."""
    return UserPublic(
        id=user.id,
        name=user.name,
        role=user.role,
        preferred_language=user.preferred_language,
        photo_url=user.photo_url,
        address_line=user.address_line,
        district=user.district,
        state=user.state,
        pincode=user.pincode,
        latitude=user.latitude,
        longitude=user.longitude,
        is_aadhaar_verified=user.is_aadhaar_verified,
        trust_score=user.trust_score,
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
        is_active=user.is_active,
    )


def build_listing_out(
    listing: Listing,
    ref_lat: Optional[float] = None,
    ref_lng: Optional[float] = None,
) -> ListingOut:
    """Serialize Listing with unit conversions, transparent pricing, and public seller."""
    try:
        photos = json.loads(listing.photos_json or "[]")
        if not isinstance(photos, list):
            photos = []
    except Exception:
        photos = []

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

    return ListingOut(
        id=listing.id,
        listing_type=listing.listing_type,
        crop_name=listing.crop_name,
        category=listing.category,
        quality_grade=listing.quality_grade,
        quantity_kg=round(listing.quantity_kg, 3),
        display_unit=listing.display_unit,
        price_per_kg=round(listing.price_per_kg, 2),
        price_per_quintal=per_kg_to_per_quintal(listing.price_per_kg),
        min_order_kg=round(listing.min_order_kg, 3),
        mandi_ref_price_per_kg=round(listing.mandi_ref_price_per_kg, 2),
        middleman_est_price_per_kg=middleman_est,
        farmer_gain_pct=farmer_gain_pct,
        retail_est_price_per_kg=retail_est,
        buyer_savings_pct=buyer_savings_pct,
        harvest_date=listing.harvest_date,
        photos=photos,
        description=listing.description,
        distance_km=distance_km,
        status=listing.status,
        created_at=listing.created_at,
        seller=build_user_public(listing.seller),
    )
