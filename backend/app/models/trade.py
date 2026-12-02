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
    offer_qty_kg = Column(Float, nullable=True)
    offer_price_per_kg = Column(Float, nullable=True)
    offer_status = Column(String(20), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    chat = relationship("Chat", back_populates="messages")


class Deal(Base):
    """Locked purchase agreement and escrow ledger."""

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
    deal_status = Column(String(20), nullable=False, default="locked")
    is_rated = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    listing = relationship("Listing")
    buyer = relationship("User", foreign_keys=[buyer_id])
    seller = relationship("User", foreign_keys=[seller_id])
    logistics = relationship("Logistics", back_populates="deal", uselist=False, cascade="all, delete-orphan")
    rating = relationship("Rating", back_populates="deal", uselist=False, cascade="all, delete-orphan")


class Logistics(Base):
    """Transport booking and delivery status tracking for a deal."""

    __tablename__ = "logistics"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    pickup_address = Column(String(300), nullable=False)
    drop_address = Column(String(300), nullable=False)
    distance_km = Column(Float, nullable=False)
    vehicle_type = Column(String(30), nullable=False)
    transport_cost = Column(Float, nullable=False)
    cost_payer = Column(String(20), nullable=False, default="buyer")
    delivery_status = Column(String(30), nullable=False, default="pickup_scheduled")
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
