from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db import Base
from app.models.common import generate_uuid, utc_now


class Chat(Base):
    """Buyer-seller negotiation chat room tied to a listing."""

    __tablename__ = "chats"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    listing_id = Column(String(36), ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    buyer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    last_message_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    listing = relationship("Listing")
    buyer = relationship("User", foreign_keys=[buyer_id])
    seller = relationship("User", foreign_keys=[seller_id])
    messages = relationship("Message", back_populates="chat", cascade="all, delete-orphan")


class Message(Base):
    """Chat message including text, structured price offers, call signals, and system events."""

    __tablename__ = "messages"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    chat_id = Column(String(36), ForeignKey("chats.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    message_type = Column(String(20), nullable=False, default="text")
    content = Column(Text, nullable=False)
    source_lang = Column(String(10), nullable=False, default="hi")
    media_url = Column(String(500), nullable=True)
    media_type = Column(String(20), nullable=True)  # audio | image
    offer_qty_kg = Column(Float, nullable=True)
    offer_price_per_kg = Column(Float, nullable=True)
    offer_status = Column(String(20), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    chat = relationship("Chat", back_populates="messages")


class Deal(Base):
    """Versioned digital purchase agreement and sandbox protected-payment ledger."""

    __tablename__ = "deals"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    listing_id = Column(String(36), ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    chat_id = Column(String(36), ForeignKey("chats.id", ondelete="CASCADE"), nullable=False, index=True)
    buyer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    agreed_qty_kg = Column(Float, nullable=False)
    agreed_price_per_kg = Column(Float, nullable=False)
    total_amount = Column(Float, nullable=False)
    escrow_status = Column(String(20), nullable=False, default="held")
    payment_protection_status = Column(String(32), nullable=False, default="protected_sandbox_held")
    deal_status = Column(String(20), nullable=False, default="locked")
    workflow_state = Column(String(24), nullable=False, default="ACCEPTED", index=True)
    current_version_no = Column(Integer, nullable=False, default=1)
    buyer_confirmed = Column(Boolean, nullable=False, default=True)
    seller_confirmed = Column(Boolean, nullable=False, default=True)
    share_phone_after_accept = Column(Boolean, nullable=False, default=False)
    is_rated = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    listing = relationship("Listing")
    buyer = relationship("User", foreign_keys=[buyer_id])
    seller = relationship("User", foreign_keys=[seller_id])
    logistics = relationship("Logistics", back_populates="deal", uselist=False, cascade="all, delete-orphan")
    rating = relationship("Rating", back_populates="deal", uselist=False, cascade="all, delete-orphan")
    versions = relationship("DealVersion", back_populates="deal", cascade="all, delete-orphan")
    events = relationship("DealEvent", back_populates="deal", cascade="all, delete-orphan")


class DealVersion(Base):
    """Append-only digital deal revision history (never modified or deleted)."""

    __tablename__ = "deal_versions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="CASCADE"), nullable=False, index=True)
    version_no = Column(Integer, nullable=False)
    proposed_by = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    qty_kg = Column(Float, nullable=False)
    price_per_kg = Column(Float, nullable=False)
    pickup_location = Column(String(300), nullable=True)
    delivery_date = Column(String(20), nullable=True)
    terms_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    deal = relationship("Deal", back_populates="versions")


class DealEvent(Base):
    """Append-only state machine transition log for digital deals."""

    __tablename__ = "deal_events"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    from_state = Column(String(24), nullable=True)
    to_state = Column(String(24), nullable=False)
    note = Column(String(400), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    deal = relationship("Deal", back_populates="events")


class Vehicle(Base):
    """Vehicle owner transport listings supporting full or shared quintal-km freight."""

    __tablename__ = "vehicles"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    owner_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    vehicle_type = Column(String(30), nullable=False)  # auto | tata_ace | mini_truck | tractor_trolley
    vehicle_number = Column(String(40), nullable=True)
    capacity_kg = Column(Float, nullable=False)
    route_from_district = Column(String(100), nullable=False, index=True)
    route_to_district = Column(String(100), nullable=False, index=True)
    available_date = Column(String(20), nullable=False, index=True)
    rate_per_km = Column(Float, nullable=False)
    allow_shared_load = Column(Boolean, nullable=False, default=True)
    wait_minutes_limit = Column(Integer, nullable=False, default=90)
    status = Column(String(20), nullable=False, default="available", index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    owner = relationship("User", foreign_keys=[owner_id])


class VehicleBooking(Base):
    """Full or shared-load freight booking with quintal-km cost split."""

    __tablename__ = "vehicle_bookings"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    vehicle_id = Column(String(36), ForeignKey("vehicles.id", ondelete="CASCADE"), nullable=False, index=True)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="SET NULL"), nullable=True, index=True)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="SET NULL"), nullable=True, index=True)
    shipper_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    load_mode = Column(String(20), nullable=False, default="shared")  # full | shared
    cargo_qty_kg = Column(Float, nullable=False)
    distance_km = Column(Float, nullable=False)
    quintal_km = Column(Float, nullable=False)
    allocated_fare = Column(Float, nullable=False)
    fare_share_ratio = Column(Float, nullable=False, default=1.0)
    buyer_loading_quality_ok = Column(Boolean, nullable=True)
    loading_measured_kg = Column(Float, nullable=True)
    loading_notes = Column(String(300), nullable=True)
    wait_status = Column(String(24), nullable=False, default="scheduled")  # scheduled | waiting | loaded | rescheduled
    reschedule_reason = Column(String(300), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class Logistics(Base):
    """Transport booking and delivery status tracking for a deal."""

    __tablename__ = "logistics"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    vehicle_id = Column(String(36), ForeignKey("vehicles.id", ondelete="SET NULL"), nullable=True, index=True)
    pickup_address = Column(String(300), nullable=False)
    drop_address = Column(String(300), nullable=False)
    distance_km = Column(Float, nullable=False)
    vehicle_type = Column(String(30), nullable=False)
    load_mode = Column(String(20), nullable=False, default="full")
    transport_cost = Column(Float, nullable=False)
    fare_share_ratio = Column(Float, nullable=False, default=1.0)
    cost_payer = Column(String(20), nullable=False, default="buyer")
    delivery_status = Column(String(30), nullable=False, default="pickup_scheduled")
    buyer_loading_quality_ok = Column(Boolean, nullable=True)
    loading_measured_kg = Column(Float, nullable=True)
    loading_checked_at = Column(DateTime(timezone=True), nullable=True)
    wait_minutes_limit = Column(Integer, nullable=False, default=90)
    reschedule_reason = Column(String(300), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    deal = relationship("Deal", back_populates="logistics")


class Rating(Base):
    """Buyer feedback feeding into seller average rating and trust score."""

    __tablename__ = "ratings"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    buyer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    seller_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    stars = Column(Integer, nullable=False)
    review_text = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    deal = relationship("Deal", back_populates="rating")
    buyer = relationship("User", foreign_keys=[buyer_id])
    seller = relationship("User", foreign_keys=[seller_id])
