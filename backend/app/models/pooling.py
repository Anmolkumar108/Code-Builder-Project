from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.db import Base
from app.models.common import generate_uuid, utc_now


class PoolOrder(Base):
    """Master buyer requirement and pooled multi-farmer order."""

    __tablename__ = "pool_orders"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    buyer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    crop_name = Column(String(120), nullable=False)
    canonical_crop_key = Column(String(64), nullable=False, index=True)
    category = Column(String(50), nullable=False, default="vegetables")
    required_qty_kg = Column(Float, nullable=False)
    original_qty = Column(Float, nullable=False)
    original_unit = Column(String(16), nullable=False, default="kg")
    max_price_per_kg = Column(Float, nullable=False)
    required_grade = Column(String(16), nullable=False, default="A")
    delivery_address = Column(String(300), nullable=False)
    delivery_district = Column(String(100), nullable=False)
    delivery_state = Column(String(100), nullable=False)
    delivery_lat = Column(Float, nullable=True)
    delivery_lng = Column(Float, nullable=True)
    max_distance_km = Column(Float, nullable=False, default=150.0)
    required_delivery_date = Column(String(20), nullable=False)
    specifications = Column(Text, nullable=True)

    strategy = Column(String(24), nullable=False, default="lowest_cost")
    negotiation_enabled = Column(Boolean, nullable=False, default=True)
    lead_aggregator_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)

    secured_qty_kg = Column(Float, nullable=False, default=0.0)
    weighted_avg_price_per_kg = Column(Float, nullable=False, default=0.0)
    estimated_transport_cost = Column(Float, nullable=False, default=0.0)
    handling_charges = Column(Float, nullable=False, default=0.0)
    estimated_spoilage_loss = Column(Float, nullable=False, default=0.0)
    split_penalty_amount = Column(Float, nullable=False, default=0.0)
    platform_fee = Column(Float, nullable=False, default=0.0)
    total_estimated_landed_cost = Column(Float, nullable=False, default=0.0)

    status = Column(String(32), nullable=False, default="matching", index=True)
    needs_buyer_decision = Column(Boolean, nullable=False, default=False)
    decision_reason = Column(Text, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    buyer = relationship("User", foreign_keys=[buyer_id])
    lead_aggregator = relationship("User", foreign_keys=[lead_aggregator_id])
    offers = relationship("PoolOffer", back_populates="pool_order", cascade="all, delete-orphan")
    lots = relationship("FarmerLot", back_populates="pool_order", cascade="all, delete-orphan")
    activities = relationship("PoolActivityLog", back_populates="pool_order", cascade="all, delete-orphan")


class PoolOffer(Base):
    """Individual consent offer sent to a matched or replacement farmer."""

    __tablename__ = "pool_offers"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_id = Column(String(36), ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    farmer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    requested_qty_kg = Column(Float, nullable=False)
    offered_price_per_kg = Column(Float, nullable=False)
    accepted_qty_kg = Column(Float, nullable=False, default=0.0)
    farmer_counter_price_per_kg = Column(Float, nullable=True)
    distance_km = Column(Float, nullable=True)

    is_replacement = Column(Boolean, nullable=False, default=False)
    replaces_offer_id = Column(String(36), nullable=True)
    material_change_flag = Column(Boolean, nullable=False, default=False)
    material_change_reason = Column(String(300), nullable=True)
    buyer_approved_change = Column(Boolean, nullable=False, default=True)

    status = Column(String(24), nullable=False, default="pending", index=True)
    response_deadline = Column(DateTime(timezone=True), nullable=False)
    farmer_note = Column(String(300), nullable=True)
    responded_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    pool_order = relationship("PoolOrder", back_populates="offers")
    listing = relationship("Listing")
    farmer = relationship("User", foreign_keys=[farmer_id])


class FarmerLot(Base):
    """Independent per-farmer lot record inside a confirmed pooled order."""

    __tablename__ = "farmer_lots"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    pool_offer_id = Column(String(36), ForeignKey("pool_offers.id", ondelete="CASCADE"), nullable=False, index=True)
    buyer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    farmer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    listing_id = Column(String(36), ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)

    crop_name = Column(String(120), nullable=False)
    agreed_qty_kg = Column(Float, nullable=False)
    agreed_price_per_kg = Column(Float, nullable=False)
    agreed_grade = Column(String(16), nullable=False)
    delivery_deadline = Column(String(20), nullable=False)

    delivery_status = Column(String(30), nullable=False, default="order_accepted", index=True)
    delivered_qty_kg = Column(Float, nullable=True)
    weighment_slip_no = Column(String(80), nullable=True)
    weighment_details = Column(Text, nullable=True)
    delivered_at = Column(DateTime(timezone=True), nullable=True)
    evidence_photos_json = Column(Text, nullable=False, default="[]")
    buyer_acknowledged = Column(Boolean, nullable=False, default=False)

    quality_status = Column(String(24), nullable=False, default="pending", index=True)
    accepted_qty_kg = Column(Float, nullable=False, default=0.0)
    rejected_qty_kg = Column(Float, nullable=False, default=0.0)
    rejection_reason = Column(Text, nullable=True)
    inspection_notes = Column(Text, nullable=True)

    settlement_status = Column(String(24), nullable=False, default="pending_delivery", index=True)
    is_replacement_lot = Column(Boolean, nullable=False, default=False)
    replaces_lot_id = Column(String(36), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    pool_order = relationship("PoolOrder", back_populates="lots")
    farmer = relationship("User", foreign_keys=[farmer_id])
    buyer = relationship("User", foreign_keys=[buyer_id])
    listing = relationship("Listing")
    dispute = relationship("LotDispute", back_populates="lot", uselist=False, cascade="all, delete-orphan")
    settlement = relationship("FarmerSettlement", back_populates="lot", uselist=False, cascade="all, delete-orphan")


class LotDispute(Base):
    """Structured resolution workflow for rejected or partially accepted lots."""

    __tablename__ = "lot_disputes"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    lot_id = Column(String(36), ForeignKey("farmer_lots.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    raised_by_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason = Column(Text, nullable=False)
    evidence_json = Column(Text, nullable=False, default="[]")
    buyer_comments = Column(Text, nullable=True)
    farmer_response = Column(Text, nullable=True)

    resolution_type = Column(String(32), nullable=False, default="pending")
    proposed_price_per_kg = Column(Float, nullable=True)
    buyer_agreed = Column(Boolean, nullable=False, default=False)
    farmer_agreed = Column(Boolean, nullable=False, default=False)
    approved_adjustment_amount = Column(Float, nullable=False, default=0.0)
    final_resolution = Column(Text, nullable=True)
    status = Column(String(32), nullable=False, default="open", index=True)
    resolved_by_admin_id = Column(String(36), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    lot = relationship("FarmerLot", back_populates="dispute")


class PaymentTransaction(Base):
    """Payment collection ledger with provider abstraction & idempotency."""

    __tablename__ = "payment_transactions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    buyer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider_name = Column(String(40), nullable=False, default="sandbox_pg")
    is_simulated = Column(Boolean, nullable=False, default=True)
    idempotency_key = Column(String(120), unique=True, nullable=False, index=True)
    provider_order_ref = Column(String(120), nullable=False)
    provider_payment_ref = Column(String(120), nullable=True, index=True)

    subtotal_produce_amount = Column(Float, nullable=False)
    transport_charges = Column(Float, nullable=False, default=0.0)
    handling_charges = Column(Float, nullable=False, default=0.0)
    other_charges = Column(Float, nullable=False, default=0.0)
    total_payable_amount = Column(Float, nullable=False)
    refunded_amount = Column(Float, nullable=False, default=0.0)
    currency = Column(String(8), nullable=False, default="INR")

    status = Column(String(24), nullable=False, default="initiated", index=True)
    webhook_signature_verified = Column(Boolean, nullable=False, default=False)
    raw_gateway_meta_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class FarmerSettlement(Base):
    """Independent per-lot settlement record with unique lot_id payout protection."""

    __tablename__ = "farmer_settlements"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    lot_id = Column(String(36), ForeignKey("farmer_lots.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    farmer_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    gross_accepted_amount = Column(Float, nullable=False, default=0.0)
    approved_deductions = Column(Float, nullable=False, default=0.0)
    platform_commission = Column(Float, nullable=False, default=0.0)
    taxes_and_charges = Column(Float, nullable=False, default=0.0)
    provider_fee = Column(Float, nullable=False, default=0.0)
    net_payable_amount = Column(Float, nullable=False, default=0.0)

    idempotency_key = Column(String(120), unique=True, nullable=True, index=True)
    payout_reference = Column(String(120), nullable=True)
    is_simulated = Column(Boolean, nullable=False, default=True)
    status = Column(String(24), nullable=False, default="pending_delivery", index=True)
    settled_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    lot = relationship("FarmerLot", back_populates="settlement")


class PoolActivityLog(Base):
    """Meaningful buyer & farmer progress events for a pooled order."""

    __tablename__ = "pool_activity_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="CASCADE"), nullable=False, index=True)
    audience = Column(String(20), nullable=False, default="buyer")  # buyer | farmer | both
    event_type = Column(String(48), nullable=False)
    message = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

    pool_order = relationship("PoolOrder", back_populates="activities")


class AuditLog(Base):
    """Immutable compliance & administrative audit trail."""

    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    actor_id = Column(String(36), nullable=True, index=True)
    actor_role = Column(String(24), nullable=False)
    action = Column(String(80), nullable=False, index=True)
    entity_type = Column(String(40), nullable=False)
    entity_id = Column(String(64), nullable=False, index=True)
    details_json = Column(Text, nullable=False, default="{}")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class StockReservation(Base):
    """Explicit stock reservation & commitment ledger with 12-24h TTL support."""

    __tablename__ = "stock_reservations"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    listing_id = Column(String(36), ForeignKey("listings.id", ondelete="CASCADE"), nullable=False, index=True)
    pool_order_id = Column(String(36), ForeignKey("pool_orders.id", ondelete="CASCADE"), nullable=True, index=True)
    pool_offer_id = Column(String(36), ForeignKey("pool_offers.id", ondelete="CASCADE"), nullable=True, index=True)
    deal_id = Column(String(36), ForeignKey("deals.id", ondelete="CASCADE"), nullable=True, index=True)
    qty_kg = Column(Float, nullable=False)
    status = Column(String(24), nullable=False, default="reserved", index=True)  # reserved | committed | released | expired
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
