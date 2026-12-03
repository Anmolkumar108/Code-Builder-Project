import math
from typing import Tuple


KG_PER_QUINTAL = 100.0
NEUTRAL_STARTER_TRUST = 50


def to_kg(quantity: float, unit: str) -> float:
    """Convert weight from kg or quintal to normalized kg."""
    if unit == "quintal":
        return round(quantity * KG_PER_QUINTAL, 3)
    return round(quantity, 3)


def price_to_per_kg(price: float, price_unit: str) -> float:
    """Convert price from ₹/kg or ₹/quintal to normalized ₹/kg."""
    if price_unit == "quintal":
        return round(price / KG_PER_QUINTAL, 2)
    return round(price, 2)


def per_kg_to_per_quintal(price_per_kg: float) -> float:
    """Convert normalized ₹/kg to ₹/quintal."""
    return round(price_per_kg * KG_PER_QUINTAL, 2)


def compute_transparent_pricing(
    price_per_kg: float,
    mandi_ref_price_per_kg: float,
) -> Tuple[float, float, float, float]:
    """Compute middleman estimate, farmer gain %, retail estimate, and buyer savings %."""
    safe_mandi = mandi_ref_price_per_kg if mandi_ref_price_per_kg > 0 else price_per_kg
    middleman_est = round(safe_mandi * 0.82, 2)
    if middleman_est > 0:
        farmer_gain_pct = round(((price_per_kg - middleman_est) / middleman_est) * 100.0, 1)
    else:
        farmer_gain_pct = 0.0

    retail_est = round(safe_mandi * 1.45, 2)
    if retail_est > 0:
        buyer_savings_pct = round(((retail_est - price_per_kg) / retail_est) * 100.0, 1)
    else:
        buyer_savings_pct = 0.0

    return middleman_est, farmer_gain_pct, retail_est, buyer_savings_pct


def compute_role_trust_score(
    *,
    is_aadhaar_verified: bool = False,
    verification_tier: str = "phone",
    total_value_inr: float = 0.0,
    total_deals: int = 0,
    avg_rating: float = 0.0,
    rating_count: int = 0,
    on_time_count: int = 0,
    late_count: int = 0,
    complaint_count: int = 0,
    cancellation_count: int = 0,
    dispute_lost_count: int = 0,
) -> int:
    """Role-specific behavioral + verification T-Score starting neutral at 50 for new users."""
    score = float(NEUTRAL_STARTER_TRUST)

    # Value-weighted completed deals bonus (logarithmic scaling up to +20)
    if total_deals > 0:
        value_bonus = min(14.0, math.log1p(max(total_value_inr, 0.0) / 5000.0) * 4.5)
        deal_bonus = min(6.0, total_deals * 1.2)
        score += value_bonus + deal_bonus

    # On-time reliability & star rating signals
    score += min(12.0, max(on_time_count, 0) * 2.5)
    if rating_count > 0 and avg_rating > 0:
        score += ((min(avg_rating, 5.0) - 3.0) / 2.0) * 10.0

    # Verification tier contribution (behavioral reliability stays clearly separated in UI)
    if verification_tier == "business_fpo":
        score += 10.0
    elif is_aadhaar_verified or verification_tier == "photo_kyc":
        score += 6.0

    # Negative behavioral signals
    score -= max(late_count, 0) * 3.0
    score -= max(complaint_count, 0) * 6.0
    score -= max(cancellation_count, 0) * 7.0
    score -= max(dispute_lost_count, 0) * 10.0

    return max(5, min(100, int(round(score))))


def compute_trust_score(
    is_aadhaar_verified: bool,
    total_deals: int,
    avg_rating: float,
    rating_count: int,
    has_location_profile: bool = True,
    verification_tier: str = "phone",
    total_value_inr: float = 0.0,
    on_time_count: int = 0,
    late_count: int = 0,
    complaint_count: int = 0,
    cancellation_count: int = 0,
    dispute_lost_count: int = 0,
) -> int:
    """Calculate the 0-100 Kisan Trust Score with neutral starter score (50) for new users."""
    _ = has_location_profile
    return compute_role_trust_score(
        is_aadhaar_verified=is_aadhaar_verified,
        verification_tier="photo_kyc" if (is_aadhaar_verified and verification_tier == "phone") else verification_tier,
        total_value_inr=total_value_inr,
        total_deals=total_deals,
        avg_rating=avg_rating,
        rating_count=rating_count,
        on_time_count=on_time_count,
        late_count=late_count,
        complaint_count=complaint_count,
        cancellation_count=cancellation_count,
        dispute_lost_count=dispute_lost_count,
    )


def refresh_user_trust_scores(user, seller_value_inr: float = 0.0, buyer_value_inr: float = 0.0) -> None:
    """Synchronize buyer_trust_score, seller_trust_score, and overall trust_score on User."""
    tier = getattr(user, "verification_tier", "phone") or "phone"
    if user.is_aadhaar_verified and tier == "phone":
        tier = "photo_kyc"
        user.verification_tier = tier

    est_seller_val = seller_value_inr or max(0.0, float(user.total_sold_kg or 0.0) * 20.0)
    est_buyer_val = buyer_value_inr or max(0.0, float(user.total_bought_kg or 0.0) * 20.0)

    user.seller_trust_score = compute_role_trust_score(
        is_aadhaar_verified=bool(user.is_aadhaar_verified),
        verification_tier=tier,
        total_value_inr=est_seller_val,
        total_deals=int(user.total_deals or 0),
        avg_rating=float(user.avg_rating or 0.0),
        rating_count=int(user.rating_count or 0),
        on_time_count=int(getattr(user, "on_time_count", 0) or 0),
        late_count=int(getattr(user, "late_count", 0) or 0),
        complaint_count=int(getattr(user, "complaint_count", 0) or 0),
        cancellation_count=int(getattr(user, "cancellation_count", 0) or 0),
        dispute_lost_count=int(getattr(user, "dispute_lost_count", 0) or 0),
    )
    user.buyer_trust_score = compute_role_trust_score(
        is_aadhaar_verified=bool(user.is_aadhaar_verified),
        verification_tier=tier,
        total_value_inr=est_buyer_val,
        total_deals=int(user.total_deals or 0),
        avg_rating=4.5 if est_buyer_val > 0 else 0.0,
        rating_count=1 if est_buyer_val > 0 else 0,
        on_time_count=int(getattr(user, "on_time_count", 0) or 0),
        late_count=int(getattr(user, "late_count", 0) or 0),
        complaint_count=int(getattr(user, "complaint_count", 0) or 0),
        cancellation_count=int(getattr(user, "cancellation_count", 0) or 0),
        dispute_lost_count=int(getattr(user, "dispute_lost_count", 0) or 0),
    )
    user.trust_score = max(user.seller_trust_score, user.buyer_trust_score)
