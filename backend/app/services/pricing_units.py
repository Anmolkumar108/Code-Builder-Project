from typing import Tuple


KG_PER_QUINTAL = 100.0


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


def compute_trust_score(
    is_aadhaar_verified: bool,
    total_deals: int,
    avg_rating: float,
    rating_count: int,
    has_location_profile: bool = True,
) -> int:
    """Calculate the 0-100 Kisan Trust Score per docs/PRODUCT_FLOW.md."""
    score = 15.0 if has_location_profile else 0.0
    if is_aadhaar_verified:
        score += 35.0
    score += min(max(total_deals, 0) * 5.0, 30.0)
    if rating_count > 0 and avg_rating > 0:
        score += (min(avg_rating, 5.0) / 5.0) * 20.0
    return max(0, min(100, int(round(score))))
