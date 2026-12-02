from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import get_current_user
from app.models.trade import Deal, Rating
from app.models.user import User
from app.schemas.trade import RatingCreateRequest, RatingCreateResponse
from app.services.pricing_units import compute_trust_score


router = APIRouter(prefix="/api/ratings", tags=["ratings"])


@router.post("", response_model=RatingCreateResponse, status_code=status.HTTP_201_CREATED)
def submit_rating(
    payload: RatingCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Allow buyer to rate seller after deal completion and atomically update trust ledger."""
    deal = db.query(Deal).filter(Deal.id == payload.deal_id).first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")
    if deal.buyer_id != current_user.id:
        raise HTTPException(status_code=403, detail="Only the buyer of this deal can submit a rating")
    if deal.deal_status != "completed":
        raise HTTPException(status_code=400, detail="Deal must be completed before submitting a rating")
    if deal.is_rated:
        raise HTTPException(status_code=400, detail="This deal has already been rated")

    seller = db.query(User).filter(User.id == deal.seller_id).first()
    if not seller:
        raise HTTPException(status_code=404, detail="Seller not found")

    rating = Rating(
        deal_id=deal.id,
        buyer_id=current_user.id,
        seller_id=seller.id,
        stars=payload.stars,
        review_text=payload.review_text.strip() if payload.review_text else None,
    )
    db.add(rating)

    old_count = seller.rating_count
    old_avg = seller.avg_rating
    new_count = old_count + 1
    new_avg = round(((old_avg * old_count) + payload.stars) / new_count, 2)

    seller.rating_count = new_count
    seller.avg_rating = new_avg
    seller.trust_score = compute_trust_score(
        is_aadhaar_verified=seller.is_aadhaar_verified,
        total_deals=seller.total_deals,
        avg_rating=new_avg,
        rating_count=new_count,
        has_location_profile=True,
    )
    deal.is_rated = True

    db.commit()
    db.refresh(rating)
    db.refresh(seller)

    return RatingCreateResponse(
        rating_id=rating.id,
        seller_avg_rating=seller.avg_rating,
        seller_trust_score=seller.trust_score,
    )
