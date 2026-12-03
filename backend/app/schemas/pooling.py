from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


WeightUnit = Literal["kg", "quintal", "ton"]
GradeFilter = Literal["A", "B", "Organic", "any"]
PoolStrategy = Literal["lowest_cost", "closest", "fastest"]


class PoolOrderCreateRequest(BaseModel):
    crop_name: str = Field(..., min_length=2, max_length=120)
    category: Optional[Literal["vegetables", "grains", "fruits", "spices", "pulses"]] = None
    required_qty: float = Field(..., gt=0)
    unit: WeightUnit = "kg"
    max_price: float = Field(..., gt=0)
    price_unit: WeightUnit = "kg"
    required_grade: GradeFilter = "A"
    delivery_address: str = Field(..., min_length=2, max_length=300)
    delivery_district: str = Field(..., min_length=2, max_length=100)
    delivery_state: str = Field(..., min_length=2, max_length=100)
    delivery_lat: Optional[float] = None
    delivery_lng: Optional[float] = None
    max_distance_km: float = Field(default=150.0, gt=0, le=2500)
    required_delivery_date: str = Field(..., min_length=8, max_length=20)
    specifications: Optional[str] = Field(default=None, max_length=1000)
    strategy: PoolStrategy = "lowest_cost"
    negotiation_enabled: bool = True
    lead_aggregator_id: Optional[str] = None
    offer_timeout_minutes: int = Field(default=720, ge=1, le=2880)
    auto_send_offers: bool = True


class PoolMatchAllocationOut(BaseModel):
    listing_id: str
    farmer_id: str
    farmer_name: str
    farmer_district: str
    is_aadhaar_verified: bool
    verification_tier: str = "phone"
    trust_score: int
    avg_rating: float
    quality_grade: str
    available_qty_kg: float
    allocated_qty_kg: float
    unit_price_per_kg: float
    distance_km: float
    est_transport_share: float
    estimated_spoilage_loss: float = 0.0
    landed_unit_cost: float
    landed_per_quintal: float = 0.0
    ranking_score: float = 50.0
    harvest_date: Optional[str] = None
    available_from: Optional[str] = None
    availability_status: str = "available_now"


class PoolCombinationOut(BaseModel):
    strategy: PoolStrategy
    label: str
    is_confirmed: bool = False
    fulfillable_qty_kg: float
    shortfall_kg: float
    farmer_count: int
    weighted_avg_price_per_kg: float
    estimated_transport_cost: float
    handling_charges: float
    estimated_spoilage_loss: float = 0.0
    split_penalty_amount: float = 0.0
    platform_fee: float = 0.0
    landed_per_quintal: float = 0.0
    total_estimated_landed_cost: float
    allocations: List[PoolMatchAllocationOut]


class PoolOfferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    pool_order_id: str
    listing_id: str
    farmer_id: str
    farmer_name: Optional[str] = None
    farmer_district: Optional[str] = None
    is_aadhaar_verified: bool = False
    trust_score: int = 15
    quality_grade: str = "A"
    requested_qty_kg: float
    offered_price_per_kg: float
    accepted_qty_kg: float
    farmer_counter_price_per_kg: Optional[float] = None
    distance_km: Optional[float] = None
    is_replacement: bool
    replaces_offer_id: Optional[str] = None
    material_change_flag: bool
    material_change_reason: Optional[str] = None
    buyer_approved_change: bool
    status: str
    response_deadline: datetime
    farmer_note: Optional[str] = None
    responded_at: Optional[datetime] = None


class FarmerIncomingOfferOut(PoolOfferOut):
    crop_name: str
    required_grade: str
    delivery_district: str
    delivery_state: str
    required_delivery_date: str
    negotiation_enabled: bool
    buyer_name: str
    buyer_order_ref: str


class FarmerOfferRespondRequest(BaseModel):
    action: Literal["accept", "reject", "partial", "negotiate", "withdraw"]
    accepted_qty_kg: Optional[float] = Field(default=None, gt=0)
    counter_price_per_kg: Optional[float] = Field(default=None, gt=0)
    note: Optional[str] = Field(default=None, max_length=300)


class BuyerMaterialChangeApprovalRequest(BaseModel):
    offer_id: str
    approve: bool


class PoolActivityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    audience: str
    event_type: str
    message: str
    created_at: datetime


class LotDisputeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    lot_id: str
    reason: str
    buyer_comments: Optional[str] = None
    farmer_response: Optional[str] = None
    resolution_type: str
    proposed_price_per_kg: Optional[float] = None
    buyer_agreed: bool
    farmer_agreed: bool
    approved_adjustment_amount: float
    final_resolution: Optional[str] = None
    status: str
    created_at: datetime


class FarmerSettlementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    lot_id: str
    pool_order_id: str
    farmer_id: str
    gross_accepted_amount: float
    approved_deductions: float
    platform_commission: float
    taxes_and_charges: float
    provider_fee: float
    net_payable_amount: float
    payout_reference: Optional[str] = None
    is_simulated: bool
    status: str
    settled_at: Optional[datetime] = None
    created_at: datetime


class FarmerLotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    pool_order_id: str
    pool_offer_id: str
    buyer_id: str
    farmer_id: str
    farmer_name: Optional[str] = None
    buyer_name: Optional[str] = None
    is_aadhaar_verified: bool = False
    listing_id: str
    crop_name: str
    agreed_qty_kg: float
    agreed_price_per_kg: float
    agreed_grade: str
    delivery_deadline: str
    delivery_status: str
    delivered_qty_kg: Optional[float] = None
    weighment_slip_no: Optional[str] = None
    weighment_details: Optional[str] = None
    delivered_at: Optional[datetime] = None
    evidence_photos: List[str] = Field(default_factory=list)
    buyer_acknowledged: bool
    quality_status: str
    accepted_qty_kg: float
    rejected_qty_kg: float
    rejection_reason: Optional[str] = None
    inspection_notes: Optional[str] = None
    settlement_status: str
    is_replacement_lot: bool
    replaces_lot_id: Optional[str] = None
    dispute: Optional[LotDisputeOut] = None
    settlement: Optional[FarmerSettlementOut] = None


class PaymentTransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    pool_order_id: str
    provider_name: str
    is_simulated: bool
    provider_order_ref: str
    provider_payment_ref: Optional[str] = None
    subtotal_produce_amount: float
    transport_charges: float
    handling_charges: float
    other_charges: float
    total_payable_amount: float
    refunded_amount: float
    currency: str
    status: str
    webhook_signature_verified: bool
    created_at: datetime


class PoolOrderDetailOut(BaseModel):
    id: str
    buyer_id: str
    buyer_name: Optional[str] = None
    crop_name: str
    category: str
    required_qty_kg: float
    original_qty: float
    original_unit: str
    max_price_per_kg: float
    required_grade: str
    delivery_address: str
    delivery_district: str
    delivery_state: str
    max_distance_km: float
    required_delivery_date: str
    specifications: Optional[str] = None
    strategy: str
    negotiation_enabled: bool
    lead_aggregator_id: Optional[str] = None
    lead_aggregator_name: Optional[str] = None
    secured_qty_kg: float
    remaining_qty_kg: float
    participating_farmers_count: int
    weighted_avg_price_per_kg: float
    estimated_transport_cost: float
    handling_charges: float
    estimated_spoilage_loss: float = 0.0
    split_penalty_amount: float = 0.0
    platform_fee: float
    total_estimated_landed_cost: float
    status: str
    needs_buyer_decision: bool
    decision_reason: Optional[str] = None
    diagnostics: Optional[str] = None
    expires_at: datetime
    created_at: datetime
    combinations: List[PoolCombinationOut] = Field(default_factory=list)
    offers: List[PoolOfferOut] = Field(default_factory=list)
    lots: List[FarmerLotOut] = Field(default_factory=list)
    payment: Optional[PaymentTransactionOut] = None
    activities: List[PoolActivityOut] = Field(default_factory=list)


class LotDeliveryUpdateRequest(BaseModel):
    delivery_status: Literal[
        "order_accepted",
        "preparing",
        "ready_for_dispatch",
        "dispatched",
        "in_transit",
        "delivered",
    ]
    delivered_qty_kg: Optional[float] = Field(default=None, gt=0)
    weighment_slip_no: Optional[str] = Field(default=None, max_length=80)
    weighment_details: Optional[str] = Field(default=None, max_length=500)
    evidence_photos: List[str] = Field(default_factory=list)


class LotQualityVerifyRequest(BaseModel):
    quality_status: Literal["under_inspection", "accepted", "partially_accepted", "rejected", "disputed"]
    accepted_qty_kg: Optional[float] = Field(default=None, ge=0)
    rejection_reason: Optional[str] = Field(default=None, max_length=500)
    inspection_notes: Optional[str] = Field(default=None, max_length=500)
    buyer_acknowledged: bool = True


class LotDisputeResolveRequest(BaseModel):
    resolution_type: Literal["replace_lot", "mutual_price_adjustment", "return_refund", "admin_review"]
    proposed_price_per_kg: Optional[float] = Field(default=None, gt=0)
    comment: Optional[str] = Field(default=None, max_length=500)


class MutualConsentDecisionRequest(BaseModel):
    agree: bool
    response_note: Optional[str] = Field(default=None, max_length=500)


class PaymentInitiateRequest(BaseModel):
    idempotency_key: str = Field(..., min_length=6, max_length=120)
    provider_name: Literal["sandbox_pg"] = "sandbox_pg"


class BuyerLoadingConfirmRequest(BaseModel):
    loaded_qty_kg: float = Field(..., gt=0)
    notes: Optional[str] = Field(default=None, max_length=500)


class BuyerShortfallActionRequest(BaseModel):
    action: Literal["find_nearby_seller", "refund_remaining"]


class SandboxPaymentConfirmRequest(BaseModel):
    simulate_outcome: Literal["captured", "failed"] = "captured"
    payment_method_label: str = Field(default="Sandbox UPI / Test Card", max_length=60)


class PaymentWebhookRequest(BaseModel):
    provider_order_ref: str
    provider_payment_ref: str
    event_status: Literal["captured", "failed", "refunded"]
    amount: float = Field(..., gt=0)
    idempotency_key: str = Field(..., min_length=6, max_length=120)
    signature: str
