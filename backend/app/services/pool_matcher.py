from datetime import datetime, timezone
from typing import Dict, Iterable, List, Optional, Set, Tuple
from sqlalchemy.orm import Session, joinedload

from app.models.listing import Listing
from app.models.user import User
from app.services.ai_advisor import CROP_SYNONYMS, expand_crop_search_terms
from app.services.geo_logistics import compute_user_distance_km, haversine_km


GRADE_RANK = {"B": 1, "A": 2, "Organic": 3}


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
    return max(0.0, round(float(listing.quantity_kg) - reserved, 3))


def is_grade_compatible(listing_grade: str, required_grade: str) -> bool:
    if required_grade == "any":
        return True
    if required_grade == "Organic":
        return listing_grade == "Organic"
    req_rank = GRADE_RANK.get(required_grade, 1)
    lst_rank = GRADE_RANK.get(listing_grade, 1)
    return lst_rank >= req_rank


def canonicalize_crop(crop_name: str) -> str:
    terms = expand_crop_search_terms(crop_name)
    for t in terms:
        if t in CROP_SYNONYMS:
            return CROP_SYNONYMS[t]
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
        crop_match = bool(terms & lst_terms) or any(
            t in lst.crop_name.lower() for t in terms if len(t) >= 3
        )
        if not crop_match:
            continue

        if not is_grade_compatible(lst.quality_grade, required_grade):
            continue

        if lst.price_per_kg > max_price_per_kg:
            continue

        today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        eff_avail = (lst.available_from or lst.harvest_date or today_str)[:10]
        if required_delivery_date and eff_avail > required_delivery_date[:10]:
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

    for item in ordered:
        if remaining <= 0:
            break
        lst: Listing = item["listing"]
        seller: User = item["seller"]
        avail = item["available_qty_kg"]
        take_kg = round(min(avail, remaining), 3)
        if take_kg <= 0:
            continue

        dist = item["distance_km"]
        trans_share = _estimate_farmer_transport_cost(dist, take_kg)
        produce_cost = take_kg * lst.price_per_kg
        landed_unit = round((produce_cost + trans_share) / take_kg, 2)

        allocations.append(
            {
                "listing_id": lst.id,
                "farmer_id": seller.id,
                "farmer_name": seller.name,
                "farmer_district": seller.district,
                "is_aadhaar_verified": seller.is_aadhaar_verified,
                "trust_score": seller.trust_score,
                "avg_rating": round(seller.avg_rating, 2),
                "quality_grade": lst.quality_grade,
                "available_qty_kg": avail,
                "allocated_qty_kg": take_kg,
                "unit_price_per_kg": round(lst.price_per_kg, 2),
                "distance_km": dist,
                "est_transport_share": trans_share,
                "landed_unit_cost": landed_unit,
                "harvest_date": lst.harvest_date,
                "available_from": (lst.available_from or lst.harvest_date or datetime.now(timezone.utc).strftime("%Y-%m-%d"))[:10],
                "availability_status": "upcoming"
                if (lst.available_from or lst.harvest_date or "")[:10] > datetime.now(timezone.utc).strftime("%Y-%m-%d")
                else "available_now",
            }
        )
        total_produce_cost += produce_cost
        total_transport += trans_share
        remaining = round(remaining - take_kg, 3)

    fulfillable = round(target_qty_kg - max(0.0, remaining), 3)
    weighted_avg = round(total_produce_cost / fulfillable, 2) if fulfillable > 0 else 0.0
    handling = round(fulfillable * 0.5, 2) if fulfillable > 0 else 0.0
    total_landed = round(total_produce_cost + total_transport + handling, 2)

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
