from datetime import datetime, timezone
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.db import get_db
from app.deps import build_listing_out, get_current_user
from app.models.listing import Listing, ListingReport
from app.models.user import User
from app.schemas.listing import ListingCreateRequest, ListingListResponse, ListingOut, ListingReportOut, ListingReportRequest
from app.services.ai_advisor import expand_crop_search_terms, resolve_mandi_reference
from app.services.crop_visuals import resolve_default_crop_photo
from app.services.listing_guard import compute_media_sha256, enforce_fake_listing_guards
from app.services.pricing_units import price_to_per_kg, to_kg
from app.services.storage import save_public_media


router = APIRouter(prefix="/api/listings", tags=["listings"])


def _parse_required_float(value, field_name: str) -> float:
    if value is None or str(value).strip() == "":
        raise HTTPException(status_code=422, detail=f"Missing required numeric field: {field_name}")
    try:
        return float(value)
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=f"Invalid numeric field: {field_name}") from exc


def _sanitize_photo_urls(urls: List[str]) -> List[str]:
    clean: List[str] = []
    for raw_url in urls:
        u = str(raw_url).strip()
        if not u:
            continue
        if u.startswith("/media/") or u.startswith("https://") or u.startswith("http://"):
            clean.append(u)
        else:
            raise HTTPException(status_code=400, detail="Unsupported photo URL scheme")
    return clean


@router.get("", response_model=ListingListResponse)
def list_listings(
    q: Optional[str] = Query(default=None),
    listing_type: str = Query(default="all"),
    category: Optional[str] = Query(default=None),
    min_qty: Optional[float] = Query(default=None, gt=0),
    max_price: Optional[float] = Query(default=None, gt=0),
    unit: str = Query(default="kg"),
    lat: Optional[float] = Query(default=None),
    lng: Optional[float] = Query(default=None),
    availability: str = Query(default="all"),
    min_verification: str = Query(default="all"),
    district: Optional[str] = Query(default=None),
    sort_by: str = Query(default="recent"),
    status_filter: str = Query(default="active", alias="status"),
    db: Session = Depends(get_db),
):
    """Search and filter unit-normalized marketplace listings."""
    query = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .filter(Listing.seller.has(User.is_active.is_(True)))
    )

    if status_filter and status_filter != "all":
        query = query.filter(Listing.status == status_filter)

    if listing_type in {"sell", "buy"}:
        query = query.filter(Listing.listing_type == listing_type)

    if category and category != "all":
        query = query.filter(Listing.category == category.strip().lower())

    if district and district.strip():
        d_clean = district.strip()
        query = query.filter(Listing.seller.has(User.district.ilike(f"%{d_clean}%")))

    if min_verification == "verified":
        query = query.filter(Listing.seller.has(User.is_aadhaar_verified.is_(True)))
    elif min_verification == "business_fpo":
        query = query.filter(Listing.seller.has(User.verification_tier == "business_fpo"))

    if q and q.strip():
        terms = expand_crop_search_terms(q)
        query = query.filter(or_(*[Listing.crop_name.ilike(f"%{term}%") for term in terms]))

    normalized_unit = unit if unit in {"kg", "quintal"} else "kg"
    if min_qty is not None:
        min_qty_kg = to_kg(min_qty, normalized_unit)
        query = query.filter(Listing.quantity_kg >= min_qty_kg)

    if max_price is not None:
        max_price_per_kg = price_to_per_kg(max_price, normalized_unit)
        query = query.filter(Listing.price_per_kg <= max_price_per_kg)

    listings = query.order_by(Listing.created_at.desc()).all()
    items = [build_listing_out(item, ref_lat=lat, ref_lng=lng) for item in listings]

    if availability in {"available_now", "upcoming"}:
        items = [x for x in items if x.availability_status == availability]

    if sort_by == "landed":
        items.sort(key=lambda x: (x.landed_est_per_quintal or 999999.0))
    elif sort_by == "trust":
        items.sort(key=lambda x: -(x.seller.seller_trust_score or x.seller.trust_score or 50))
    elif lat is not None and lng is not None:
        items.sort(key=lambda x: (x.distance_km is None, x.distance_km or 999999.0))

    return ListingListResponse(items=items)


@router.post("", response_model=ListingOut, status_code=status.HTTP_201_CREATED)
async def create_listing(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a sell or buy listing via JSON or multipart/form-data, normalizing to kg."""
    content_type = request.headers.get("content-type", "").lower()
    photo_urls: List[str] = []

    if "application/json" in content_type:
        body = await request.json()
        try:
            payload = ListingCreateRequest(**body)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        photo_urls = _sanitize_photo_urls(list(payload.photos))
    else:
        form = await request.form()
        uploaded_files = form.getlist("photos")
        for item in uploaded_files:
            if hasattr(item, "filename") and item.filename:
                photo_urls.append(await save_public_media(item, prefix="crop"))
            elif isinstance(item, str) and item.strip():
                photo_urls.extend(_sanitize_photo_urls([item.strip()]))

        raw = {
            "listing_type": form.get("listing_type") or "sell",
            "crop_name": form.get("crop_name"),
            "category": form.get("category"),
            "quality_grade": form.get("quality_grade") or "A",
            "quantity": _parse_required_float(form.get("quantity"), "quantity"),
            "unit": form.get("unit") or "kg",
            "price": _parse_required_float(form.get("price"), "price"),
            "price_unit": form.get("price_unit") or "kg",
            "min_price": _parse_required_float(form.get("min_price"), "min_price") if form.get("min_price") else None,
            "photo_geo_lat": _parse_required_float(form.get("photo_geo_lat"), "photo_geo_lat") if form.get("photo_geo_lat") else None,
            "photo_geo_lng": _parse_required_float(form.get("photo_geo_lng"), "photo_geo_lng") if form.get("photo_geo_lng") else None,
            "min_order": _parse_required_float(form.get("min_order") or 10.0, "min_order"),
            "min_order_unit": form.get("min_order_unit") or "kg",
            "harvest_date": form.get("harvest_date") or None,
            "available_from": form.get("available_from") or form.get("harvest_date") or None,
            "description": form.get("description") or None,
            "photos": photo_urls,
        }
        try:
            payload = ListingCreateRequest(**raw)
        except Exception as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    quantity_kg = to_kg(payload.quantity, payload.unit)
    price_per_kg = price_to_per_kg(payload.price, payload.price_unit)
    min_price_per_kg = (
        price_to_per_kg(payload.min_price, payload.price_unit)
        if payload.min_price is not None
        else None
    )
    min_order_kg = to_kg(payload.min_order, payload.min_order_unit)

    if min_order_kg > quantity_kg:
        raise HTTPException(status_code=400, detail="min_order cannot exceed total available quantity")
    if min_price_per_kg is not None and min_price_per_kg > price_per_kg:
        raise HTTPException(status_code=400, detail="min_price cannot exceed listed price")

    if not photo_urls:
        photo_urls = [resolve_default_crop_photo(payload.crop_name, payload.category)]

    primary_hash = compute_media_sha256(photo_urls[0])
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    avail_date = (payload.available_from or payload.harvest_date or today_str).strip()
    _, mandi_ref, _ = resolve_mandi_reference(payload.crop_name, db=db)

    enforce_fake_listing_guards(
        db=db,
        seller=current_user,
        quantity_kg=quantity_kg,
        price_per_kg=price_per_kg,
        mandi_ref_price_per_kg=mandi_ref,
        primary_photo_hash=primary_hash,
        listing_type=payload.listing_type,
    )

    listing = Listing(
        seller_id=current_user.id,
        listing_type=payload.listing_type,
        crop_name=payload.crop_name.strip(),
        category=payload.category,
        quality_grade=payload.quality_grade,
        quantity_kg=quantity_kg,
        display_unit=payload.unit,
        price_per_kg=price_per_kg,
        min_price_per_kg=min_price_per_kg,
        min_order_kg=min_order_kg,
        mandi_ref_price_per_kg=mandi_ref,
        harvest_date=payload.harvest_date or avail_date,
        available_from=avail_date,
        district=current_user.district,
        state=current_user.state,
        photos_json=json.dumps(photo_urls),
        primary_photo_hash=primary_hash,
        photo_geo_lat=payload.photo_geo_lat if payload.photo_geo_lat is not None else current_user.latitude,
        photo_geo_lng=payload.photo_geo_lng if payload.photo_geo_lng is not None else current_user.longitude,
        description=payload.description,
        status="active",
    )
    db.add(listing)
    db.commit()
    db.refresh(listing)

    return build_listing_out(listing)


@router.post("/{listing_id}/report", response_model=ListingReportOut, status_code=status.HTTP_201_CREATED)
def report_listing(
    listing_id: str,
    payload: ListingReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Report a suspicious or fake listing for immediate admin moderation."""
    listing = db.query(Listing).filter(Listing.id == listing_id).first()
    if not listing:
        raise HTTPException(status_code=404, detail="Listing not found")
    if listing.seller_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot report your own listing")

    existing = (
        db.query(ListingReport)
        .filter(
            ListingReport.listing_id == listing_id,
            ListingReport.reporter_id == current_user.id,
            ListingReport.status == "open",
        )
        .first()
    )
    if existing:
        return ListingReportOut.model_validate(existing)

    rep = ListingReport(
        listing_id=listing.id,
        reporter_id=current_user.id,
        reason=payload.reason.strip(),
        status="open",
    )
    listing.report_count = int(getattr(listing, "report_count", 0) or 0) + 1
    db.add(rep)
    db.commit()
    db.refresh(rep)
    return ListingReportOut.model_validate(rep)


@router.get("/{listing_id}", response_model=ListingOut)
def get_listing_detail(
    listing_id: str,
    lat: Optional[float] = Query(default=None),
    lng: Optional[float] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Fetch full listing detail including transparent pricing and seller public profile."""
    listing = (
        db.query(Listing)
        .options(joinedload(Listing.seller))
        .filter(Listing.id == listing_id)
        .first()
    )
    if not listing or not listing.seller or not listing.seller.is_active:
        raise HTTPException(status_code=404, detail="Listing not found")
    return build_listing_out(listing, ref_lat=lat, ref_lng=lng)
