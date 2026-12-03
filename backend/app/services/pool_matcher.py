from datetime import datetime, timezone
from typing import Dict, Iterable, List, Optional, Set, Tuple
from sqlalchemy.orm import Session, joinedload

from app.models.listing import Listing
from app.models.user import User
from app.services.ai_advisor import CROP_SYNONYMS, expand_crop_search_terms
from app.services.geo_logistics import compute_user_distance_km, haversine_km


GRADE_RANK = {"B": 1, "A": 2, "Organic": 3}
VERIFICATION_RANK = {"phone": 1, "photo_kyc": 2, "business_fpo": 3}
SPOILAGE_BASE_RATE = {
    "vegetables": 0.018,
    "fruits": 0.022,
    "grains": 0.004,
    "pulses": 0.005,
    "spices": 0.004,
}


def estimate_spoilage_loss(produce_cost: float, category: str, distance_km: float) -> float:
    """Estimate transit shrinkage/spoilage cost based on crop perishability and distance."""
    base = SPOILAGE_BASE_RATE.get(category or "vegetables", 0.012)
    distance_factor = min(0.02, max(0.0, distance_km / 5000.0))
    return round(produce_cost * (base + distance_factor), 2)


def compute_landed_cost_components(
    qty_kg: float,
    unit_price_per_kg: float,
    distance_km: float,
    category: str,
    farmer_count: int = 1,
) -> Dict[str, float]:
    """Compute transparent landed cost: produce + freight + handling + loss + platform fee + split penalty."""
    produce_cost = round(qty_kg * unit_price_per_kg, 2)
    transport_cost = _estimate_farmer_transport_cost(distance_km, qty_kg)
    handling = round(qty_kg * 0.5, 2) if qty_kg > 0 else 0.0
    spoilage = estimate_spoilage_loss(produce_cost, category, distance_km) if qty_kg > 0 else 0.0
    platform_fee = round(produce_cost * 0.015, 2) if qty_kg > 0 else 0.0
    split_penalty = round(max(0, farmer_count - 1) * 45.0, 2)
    total = round(produce_cost + transport_cost + handling + spoilage + platform_fee + split_penalty, 2)
    per_kg = round(total / qty_kg, 2) if qty_kg > 0 else 0.0
    return {
        "produce_cost": produce_cost,
        "transport_cost": transport_cost,
        "handling_charges": handling,
        "estimated_spoilage_loss": spoilage,
        "platform_fee": platform_fee,
        "split_penalty_amount": split_penalty,
        "total_landed_cost": total,
        "landed_per_kg": per_kg,
        "landed_per_quintal": round(per_kg * 100.0, 2),
    }


def compute_7factor_ranking_score(
    *,
    landed_per_kg: float,
    max_price_per_kg: float,
    quality_grade: str,
    seller_trust_score: int,
    is_available_now: bool,
    available_qty_kg: float,
    target_qty_kg: float,
    distance_km: float,
    max_distance_km: float,
    verification_tier: str,
    is_aadhaar_verified: bool,
) -> Tuple[float, Dict[str, float]]:
    """Compute 7-factor weighted ranking score: cost, quality, trust, time, capacity, preference, verification."""
    ceiling = max(max_price_per_kg * 1.15, landed_per_kg, 1.0)
    cost_score = max(0.0, min(100.0, (1.0 - (landed_per_kg / (ceiling * 1.25))) * 100.0))
    quality_score = {"B": 65.0, "A": 88.0, "Organic": 100.0}.get(quality_grade, 75.0)
    trust_val = float(seller_trust_score if seller_trust_score > 0 else 50)
    time_score = 100.0 if is_available_now else 68.0
    capacity_ratio = min(1.0, available_qty_kg / max(target_qty_kg, 1.0))
    capacity_score = round(40.0 + capacity_ratio * 60.0, 1)
    preference_score = max(0.0, min(100.0, (1.0 - (distance_km / max(max_distance_km, 1.0))) * 100.0))
    eff_tier = "photo_kyc" if (is_aadhaar_verified and verification_tier == "phone") else verification_tier
    verification_score = {"phone": 45.0, "photo_kyc": 85.0, "business_fpo": 100.0}.get(eff_tier, 45.0)

    total = round(
        cost_score * 0.28
        + quality_score * 0.14
        + trust_val * 0.18
        + time_score * 0.12
        + capacity_score * 0.10
        + preference_score * 0.08
        + verification_score * 0.10,
        1,
    )
    breakdown = {
        "cost": round(cost_score, 1),
        "quality": round(quality_score, 1),
        "trust": round(trust_val, 1),
        "time": round(time_score, 1),
        "capacity": round(capacity_score, 1),
        "preference": round(preference_score, 1),
        "verification": round(verification_score, 1),
    }
    return total, breakdown


def normalize_weight_to_kg(quantity: float, unit: str) -> float:
    if unit == "ton":
        return round(quantity * 1000.0, 3)
    if unit == "quintal":
        return round(quantity * 100.0, 3)
    return round(quantity, 3)


def normalize_price_to_per_kg(price: float, unit: str) -> float:
    if unit == "ton":
        return round(price / 1000.0, 2)
    if unit == "quintal":
        return round(price / 100.0, 2)
    return round(price, 2)


def get_available_qty_kg(listing: Listing) -> float:
    reserved = float(listing.reserved_qty_kg or 0.0)
    committed = float(getattr(listing, "committed_qty_kg", 0.0) or 0.0)
    return max(0.0, round(float(listing.quantity_kg) - reserved - committed, 3))


def is_grade_compatible(listing_grade: str, required_grade: str) -> bool:
    if required_grade == "any":
        return True
    if required_grade == "Organic":
        return listing_grade == "Organic"
    req_rank = GRADE_RANK.get(required_grade, 1)
    lst_rank = GRADE_RANK.get(listing_grade, 1)
    return lst_rank >= req_rank


def _parse_date_ymd(raw: Optional[str]) -> Optional[str]:
    """Normalize YYYY-MM-DD or DD-MM-YYYY strings into YYYY-MM-DD for safe comparison."""
    if not raw:
        return None
    s = raw.strip()[:10]
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return s if len(s) == 10 and s[4] == "-" else None


def canonicalize_crop(crop_name: str) -> str:
    terms = expand_crop_search_terms(crop_name)
    for t in terms:
        if t in CROP_SYNONYMS:
            return CROP_SYNONYMS[t]
    for tok in crop_name.strip().lower().replace("(", " ").replace(")", " ").split():
        if tok in CROP_SYNONYMS:
            return CROP_SYNONYMS[tok]
    return terms[-1] if terms else crop_name.strip().lower()


def _estimate_distance_for_listing(
    seller: User,
    delivery_lat: Optional[float],
    delivery_lng: Optional[float],
    delivery_district: str,
    delivery_state: str,
) -> float:
    direct = haversine_km(seller.latitude, seller.longitude, delivery_lat, delivery_lng)
    if direct is not None:
        return max(direct, 1.0)
    if seller.district.strip().lower() == delivery_district.strip().lower():
        return 10.0
    if seller.state.strip().lower() == delivery_state.strip().lower():
        return 45.0
    return 120.0


def _estimate_farmer_transport_cost(distance_km: float, qty_kg: float) -> float:
    # Shared pooling freight tier based on distance + weight
    if qty_kg <= 300:
        per_km, min_fare = 6.0, 80.0
    elif qty_kg <= 1500:
        per_km, min_fare = 10.0, 140.0
    else:
        per_km, min_fare = 14.0, 220.0
    return round(max(min_fare, distance_km * per_km), 2)


def _find_eligible_candidates(
    db: Session,
    buyer_id: str,
    crop_name: str,
    required_grade: str,
    max_price_per_kg: float,
    delivery_lat: Optional[float],
    delivery_lng: Optional[float],
    delivery_district: str,
    delivery_state: str,
    max_distance_km: float,
    required_delivery_date: str,
    excluded_listing_ids: Optional[Set[str]] = None,
    excluded_farmer_ids: Optional[Set[str]] = None,
) -> List[dict]:
    excluded_listings = excluded_listing_ids or set()
    excluded_farmers = excluded_farmer_ids or set()

    terms = set(expand_crop_search_terms(crop_name))
    canonical = canonicalize_crop(crop_name)
    terms.add(canonical)

    listings = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .filter(
            Listing.listing_type == "sell",
            Listing.status == "active",
            Listing.seller_id != buyer_id,
        )
        .all()
    )

    candidates: List[dict] = []
    for lst in listings:
        if lst.id in excluded_listings or lst.seller_id in excluded_farmers:
            continue
        if not lst.seller or not lst.seller.is_active:
            continue

        avail_kg = get_available_qty_kg(lst)
        if avail_kg <= 0:
            continue

        lst_terms = set(expand_crop_search_terms(lst.crop_name))
        lst_canon = canonicalize_crop(lst.crop_name)
        lst_terms.add(lst_canon)
        crop_match = (
            lst_canon == canonical
            or bool(terms & lst_terms)
            or any(t in lst.crop_name.lower() for t in terms if len(t) >= 3)
        )
        if not crop_match:
            continue

        if not is_grade_compatible(lst.quality_grade, required_grade):
            continue

        if lst.price_per_kg > max_price_per_kg:
            continue
        if getattr(lst, "min_price_per_kg", None) and lst.min_price_per_kg > max_price_per_kg:
            continue

        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        eff_avail = _parse_date_ymd(lst.available_from or lst.harvest_date) or today_str
        req_date_norm = _parse_date_ymd(required_delivery_date)
        if req_date_norm and eff_avail > req_date_norm:
            continue

        dist_km = _estimate_distance_for_listing(
            lst.seller,
            delivery_lat,
            delivery_lng,
            delivery_district,
            delivery_state,
        )
        if dist_km > max_distance_km:
            continue

        candidates.append(
            {
                "listing": lst,
                "seller": lst.seller,
                "available_qty_kg": avail_kg,
                "distance_km": dist_km,
            }
        )
    return candidates


def _build_combination_for_strategy(
    candidates: List[dict],
    target_qty_kg: float,
    strategy: str,
) -> dict:
    def sort_key(item: dict):
        lst: Listing = item["listing"]
        seller: User = item["seller"]
        dist = item["distance_km"]
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        eff_avail = (lst.available_from or lst.harvest_date or today_str)[:10]
        is_upcoming = 1 if eff_avail > today_str else 0

        est_share = _estimate_farmer_transport_cost(dist, min(item["available_qty_kg"], target_qty_kg))
        unit_transport = est_share / max(min(item["available_qty_kg"], target_qty_kg), 1.0)
        landed_unit = lst.price_per_kg + unit_transport
        reliability_penalty = -(
            (30 if seller.is_aadhaar_verified else 0) + seller.trust_score * 0.2 + seller.avg_rating * 4
        )
        if strategy == "closest":
            return (is_upcoming, dist, landed_unit, reliability_penalty)
        if strategy == "fastest":
            return (
                is_upcoming,
                eff_avail,
                0 if seller.is_aadhaar_verified else 1,
                -(seller.trust_score),
                dist,
                lst.price_per_kg,
            )
        # lowest_cost default
        return (is_upcoming, round(landed_unit, 3), lst.price_per_kg, dist, reliability_penalty)

    ordered = sorted(candidates, key=sort_key)
    remaining = round(target_qty_kg, 3)
    allocations: List[dict] = []
    total_produce_cost = 0.0
    total_transport = 0.0
    total_spoilage = 0.0

    for item in ordered:
        if remaining <= 0:
            break
        lst: Listing = item["listing"]
        seller: User = item["seller"]
        avail = item["available_qty_kg"]
        take_kg = round(min(avail, remaining), 3)
        if take_kg <= 0:
            continue
        # Respect seller minimum lot constraint unless remaining shortfall is smaller than min_order on single-lot match
        if take_kg < float(lst.min_order_kg or 0.0) and avail >= float(lst.min_order_kg or 0.0) and remaining >= avail:
            take_kg = min(avail, float(lst.min_order_kg))

        dist = item["distance_km"]
        trans_share = _estimate_farmer_transport_cost(dist, take_kg)
        produce_cost = take_kg * lst.price_per_kg
        spoilage_share = estimate_spoilage_loss(produce_cost, lst.category, dist)
        handling_share = round(take_kg * 0.5, 2)
        fee_share = round(produce_cost * 0.015, 2)
        landed_unit = round((produce_cost + trans_share + handling_share + spoilage_share + fee_share) / take_kg, 2)
        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        eff_avail = (lst.available_from or lst.harvest_date or today_str)[:10]
        is_avail_now = eff_avail <= today_str
        eff_tier = getattr(seller, "verification_tier", "phone") or "phone"
        seller_t_score = int(getattr(seller, "seller_trust_score", None) or seller.trust_score or 50)
        rank_score, rank_breakdown = compute_7factor_ranking_score(
            landed_per_kg=landed_unit,
            max_price_per_kg=lst.price_per_kg * 1.15,
            quality_grade=lst.quality_grade,
            seller_trust_score=seller_t_score,
            is_available_now=is_avail_now,
            available_qty_kg=avail,
            target_qty_kg=target_qty_kg,
            distance_km=dist,
            max_distance_km=150.0,
            verification_tier=eff_tier,
            is_aadhaar_verified=bool(seller.is_aadhaar_verified),
        )

        allocations.append(
            {
                "listing_id": lst.id,
                "farmer_id": seller.id,
                "farmer_name": seller.name,
                "farmer_district": seller.district,
                "is_aadhaar_verified": seller.is_aadhaar_verified,
                "verification_tier": eff_tier,
                "trust_score": seller_t_score,
                "avg_rating": round(seller.avg_rating, 2),
                "quality_grade": lst.quality_grade,
                "available_qty_kg": avail,
                "allocated_qty_kg": take_kg,
                "unit_price_per_kg": round(lst.price_per_kg, 2),
                "distance_km": dist,
                "est_transport_share": trans_share,
                "estimated_spoilage_loss": spoilage_share,
                "landed_unit_cost": landed_unit,
                "landed_per_quintal": round(landed_unit * 100.0, 2),
                "ranking_score": rank_score,
                "ranking_breakdown": rank_breakdown,
                "harvest_date": lst.harvest_date,
                "available_from": eff_avail,
                "availability_status": "available_now" if is_avail_now else "upcoming",
            }
        )
        total_produce_cost += produce_cost
        total_transport += trans_share
        total_spoilage += spoilage_share
        remaining = round(remaining - take_kg, 3)

    fulfillable = round(target_qty_kg - max(0.0, remaining), 3)
    weighted_avg = round(total_produce_cost / fulfillable, 2) if fulfillable > 0 else 0.0
    handling = round(fulfillable * 0.5, 2) if fulfillable > 0 else 0.0
    platform_fee = round(total_produce_cost * 0.015, 2) if fulfillable > 0 else 0.0
    split_penalty = round(max(0, len(allocations) - 1) * 45.0, 2)
    total_landed = round(
        total_produce_cost + total_transport + handling + total_spoilage + platform_fee + split_penalty, 2
    )
    landed_per_qtl = round((total_landed / fulfillable) * 100.0, 2) if fulfillable > 0 else 0.0

    labels = {
        "lowest_cost": "Lowest Total Landed Cost",
        "closest": "Closest Verified Suppliers",
        "fastest": "Fastest Fulfilment & High Reliability",
    }

    return {
        "strategy": strategy,
        "label": labels.get(strategy, strategy),
        "is_confirmed": False,
        "fulfillable_qty_kg": fulfillable,
        "shortfall_kg": max(0.0, remaining),
        "farmer_count": len(allocations),
        "weighted_avg_price_per_kg": weighted_avg,
        "estimated_transport_cost": round(total_transport, 2),
        "handling_charges": handling,
        "estimated_spoilage_loss": round(total_spoilage, 2),
        "split_penalty_amount": split_penalty,
        "platform_fee": platform_fee,
        "landed_per_quintal": landed_per_qtl,
        "total_estimated_landed_cost": total_landed,
        "allocations": allocations,
    }


def compute_pool_combinations(
    db: Session,
    buyer_id: str,
    crop_name: str,
    required_qty_kg: float,
    required_grade: str,
    max_price_per_kg: float,
    delivery_lat: Optional[float],
    delivery_lng: Optional[float],
    delivery_district: str,
    delivery_state: str,
    max_distance_km: float,
    required_delivery_date: str,
    excluded_listing_ids: Optional[Set[str]] = None,
    excluded_farmer_ids: Optional[Set[str]] = None,
) -> List[dict]:
    """Compute 3 rules-based multi-farmer combinations (never pre-confirmed)."""
    candidates = _find_eligible_candidates(
        db=db,
        buyer_id=buyer_id,
        crop_name=crop_name,
        required_grade=required_grade,
        max_price_per_kg=max_price_per_kg,
        delivery_lat=delivery_lat,
        delivery_lng=delivery_lng,
        delivery_district=delivery_district,
        delivery_state=delivery_state,
        max_distance_km=max_distance_km,
        required_delivery_date=required_delivery_date,
        excluded_listing_ids=excluded_listing_ids,
        excluded_farmer_ids=excluded_farmer_ids,
    )
    return [
        _build_combination_for_strategy(candidates, required_qty_kg, strat)
        for strat in ("lowest_cost", "closest", "fastest")
    ]


def diagnose_pool_matching_gaps(
    db: Session,
    buyer_id: str,
    crop_name: str,
    required_grade: str,
    max_price_per_kg: float,
    delivery_lat: Optional[float],
    delivery_lng: Optional[float],
    delivery_district: str,
    delivery_state: str,
    max_distance_km: float,
    required_delivery_date: str,
) -> Optional[str]:
    """Explain clearly in Hindi+English why active listings for this crop were filtered out."""
    terms = set(expand_crop_search_terms(crop_name))
    canonical = canonicalize_crop(crop_name)
    terms.add(canonical)
    req_date_norm = _parse_date_ymd(required_delivery_date)
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    listings = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .filter(Listing.listing_type == "sell", Listing.status == "active")
        .all()
    )

    same_crop = []
    for lst in listings:
        lst_canon = canonicalize_crop(lst.crop_name)
        lst_terms = set(expand_crop_search_terms(lst.crop_name))
        lst_terms.add(lst_canon)
        if lst_canon == canonical or (terms & lst_terms) or any(t in lst.crop_name.lower() for t in terms if len(t) >= 3):
            same_crop.append(lst)

    if not same_crop:
        return f"बाज़ार में '{crop_name}' की कोई सक्रिय बेचने वाली लिस्टिंग नहीं मिली।"

    other_sellers = [l for l in same_crop if l.seller_id != buyer_id and l.seller and l.seller.is_active]
    if not other_sellers:
        return f"'{crop_name}' की लिस्टिंग आपके अपने खाते की है (खरीदार अपनी ही लिस्टिंग से पूल नहीं बना सकता)।"

    with_stock = [l for l in other_sellers if get_available_qty_kg(l) > 0]
    if not with_stock:
        return f"'{crop_name}' की {len(other_sellers)} लिस्टिंग मिलीं, लेकिन उनका सारा स्टॉक पहले से रिज़र्व/बुक हो चुका है।"

    reasons = []
    grade_ok = [l for l in with_stock if is_grade_compatible(l.quality_grade, required_grade)]
    if not grade_ok:
        grades = sorted({l.quality_grade for l in with_stock})
        reasons.append(f"ग्रेड: उपलब्ध ग्रेड {', '.join(grades)} (माँगा गया: {required_grade})")

    price_ok = [l for l in (grade_ok or with_stock) if l.price_per_kg <= max_price_per_kg]
    if not price_ok:
        min_p = min(l.price_per_kg for l in (grade_ok or with_stock))
        reasons.append(f"कीमत: न्यूनतम उपलब्ध ₹{min_p:g}/kg है जबकि आपका अधिकतम बजट ₹{max_price_per_kg:g}/kg है")

    pool_check = price_ok or grade_ok or with_stock
    dist_ok = [
        l for l in pool_check
        if _estimate_distance_for_listing(l.seller, delivery_lat, delivery_lng, delivery_district, delivery_state) <= max_distance_km
    ]
    if not dist_ok:
        min_d = min(
            _estimate_distance_for_listing(l.seller, delivery_lat, delivery_lng, delivery_district, delivery_state)
            for l in pool_check
        )
        reasons.append(f"दूरी: सबसे नज़दीकी किसान {min_d:g} km दूर है (सीमा {max_distance_km:g} km रखी गई)")

    date_ok = [
        l for l in (dist_ok or pool_check)
        if not req_date_norm or (_parse_date_ymd(l.available_from or l.harvest_date) or today_str) <= req_date_norm
    ]
    if not date_ok:
        reasons.append(f"तारीख: फसल तैयार होने की तारीख {required_delivery_date} के बाद की है")

    if not reasons:
        return None
    return " | ".join(reasons)
