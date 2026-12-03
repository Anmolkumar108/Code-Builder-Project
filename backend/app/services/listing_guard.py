import hashlib
from pathlib import Path
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.config import settings
from app.models.listing import Listing
from app.models.user import User


UNVERIFIED_MAX_LISTING_KG = 500.0


def compute_media_sha256(media_url: str) -> Optional[str]:
    """Compute SHA-256 hex digest for locally stored /media/* images to prevent duplicate fake uploads."""
    if not media_url or not media_url.startswith("/media/"):
        return None
    rel = media_url[len("/media/") :].lstrip("/")
    if rel.startswith("crops/"):
        # Default auto-generated crop illustrations are legitimately reused when user uploads no photo
        return None
    file_path = (settings.public_media_path / rel).resolve()
    if not file_path.exists() or not file_path.is_file():
        return None
    return hashlib.sha256(file_path.read_bytes()).hexdigest()


def enforce_fake_listing_guards(
    *,
    db: Session,
    seller: User,
    quantity_kg: float,
    price_per_kg: float,
    mandi_ref_price_per_kg: float,
    primary_photo_hash: Optional[str],
    listing_type: str = "sell",
) -> None:
    """Enforce anti-fake rules: unverified seller cap and duplicate image hash check."""
    if listing_type == "sell" and not seller.is_aadhaar_verified and seller.verification_tier == "phone":
        if quantity_kg > UNVERIFIED_MAX_LISTING_KG:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"New unverified seller limit is {UNVERIFIED_MAX_LISTING_KG:g} kg (5 Quintal). "
                    "Complete photo KYC verification to list higher quantities."
                ),
            )

    if primary_photo_hash:
        duplicate = (
            db.query(Listing)
            .filter(
                Listing.primary_photo_hash == primary_photo_hash,
                Listing.seller_id != seller.id,
                Listing.status == "active",
            )
            .first()
        )
        if duplicate:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Duplicate listing image detected from another account. "
                    "Please upload a fresh live photo of your crop."
                ),
            )

    # Reject blatantly fraudulent zero/extreme pricing anomalies (>4x or <0.2x mandi rate)
    if mandi_ref_price_per_kg > 0:
        if price_per_kg > mandi_ref_price_per_kg * 5.0 or price_per_kg < mandi_ref_price_per_kg * 0.15:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Listed rate ₹{price_per_kg:g}/kg is an extreme anomaly vs district mandi rate "
                    f"₹{mandi_ref_price_per_kg:g}/kg. Please verify your price."
                ),
            )
