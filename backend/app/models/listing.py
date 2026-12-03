from sqlalchemy import Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db import Base
from app.models.common import generate_uuid, utc_now


class Listing(Base):
    """Farmer sell offers and buyer demand requests normalized to kg."""

    __tablename__ = "listings"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    seller_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_type = Column(String(10), nullable=False, default="sell", index=True)
    crop_name = Column(String(120), nullable=False, index=True)
    category = Column(String(50), nullable=False, index=True)
    quality_grade = Column(String(10), nullable=False, default="A")
    quantity_kg = Column(Float, nullable=False)
    reserved_qty_kg = Column(Float, nullable=False, default=0.0)
    committed_qty_kg = Column(Float, nullable=False, default=0.0)
    display_unit = Column(String(10), nullable=False, default="quintal")
    price_per_kg = Column(Float, nullable=False)
    min_price_per_kg = Column(Float, nullable=True)
    min_order_kg = Column(Float, nullable=False, default=10.0)
    mandi_ref_price_per_kg = Column(Float, nullable=False)
    harvest_date = Column(String(20), nullable=True)
    available_from = Column(String(20), nullable=True, index=True)
    district = Column(String(100), nullable=True, index=True)
    state = Column(String(100), nullable=True)
    photos_json = Column(Text, nullable=False, default="[]")
    primary_photo_hash = Column(String(64), nullable=True, index=True)
    photo_geo_lat = Column(Float, nullable=True)
    photo_geo_lng = Column(Float, nullable=True)
    report_count = Column(Integer, nullable=False, default=0)
    description = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="active", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    seller = relationship("User", back_populates="listings")


class MandiPrice(Base):
    """Admin-managed live government mandi reference rates for AI Fair Price Advisor."""

    __tablename__ = "mandi_prices"

    crop_key = Column(String(64), primary_key=True)
    display_name = Column(String(120), nullable=False)
    category = Column(String(50), nullable=False, default="vegetables")
    mandi_price_per_kg = Column(Float, nullable=False)
    demand_trend = Column(String(20), nullable=False, default="moderate")
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class ListingReport(Base):
    """Community and buyer spam/fake listing reports for admin moderation."""

    __tablename__ = "listing_reports"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    listing_id = Column(String(36), ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    reporter_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    reason = Column(String(300), nullable=False)
    status = Column(String(20), nullable=False, default="open", index=True)  # open | dismissed | removed
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
