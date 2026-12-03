export type LanguageCode =
  | "en"
  | "hi"
  | "bn"
  | "mr"
  | "te"
  | "ta"
  | "gu"
  | "pa"
  | "kn"
  | "ml"
  | "or"
  | "ur";

export type UnitType = "kg" | "quintal";
export type CategoryType = "vegetables" | "grains" | "fruits" | "spices" | "pulses";
export type VehicleType = "auto" | "tata_ace" | "mini_truck" | "tractor_trolley";
export type CostPayerType = "buyer" | "seller" | "split_50_50";
export type DeliveryStatusType =
  | "pickup_scheduled"
  | "picked_up"
  | "in_transit"
  | "delivered";

export interface UserPublic {
  id: string;
  name: string;
  role: string;
  preferred_language: LanguageCode | string;
  photo_url: string | null;
  village?: string | null;
  address_line: string;
  district: string;
  state: string;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  is_aadhaar_verified: boolean;
  verification_tier?: string;
  trust_score: number;
  buyer_trust_score?: number;
  seller_trust_score?: number;
  on_time_count?: number;
  late_count?: number;
  complaint_count?: number;
  cancellation_count?: number;
  dispute_lost_count?: number;
  avg_rating: number;
  rating_count: number;
  total_sold_kg: number;
  total_bought_kg: number;
  total_deals: number;
}

export interface UserMe extends UserPublic {
  email: string | null;
  phone_masked: string | null;
  masked_aadhaar: string | null;
  kyc_status?: string;
  business_proof_doc?: string | null;
  dpdp_consent_at?: string | null;
  is_active?: boolean;
}

export interface SendOtpResponse {
  sent: boolean;
  identifier: string;
  channel: "phone" | "email";
  expires_in_seconds: number;
  delivered_via: string;
  demo_otp: string | null;
}

export interface VerifyOtpResponse {
  verified: boolean;
  otp_token: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserMe;
}

export interface ListingOut {
  id: string;
  listing_type: "sell" | "buy" | string;
  crop_name: string;
  category: CategoryType | string;
  quality_grade: string;
  quantity_kg: number;
  reserved_qty_kg?: number;
  committed_qty_kg?: number;
  available_qty_kg?: number;
  display_unit: UnitType | string;
  price_per_kg: number;
  price_per_quintal: number;
  min_price_per_kg?: number | null;
  landed_est_per_quintal?: number | null;
  min_order_kg: number;
  mandi_ref_price_per_kg: number;
  middleman_est_price_per_kg: number;
  farmer_gain_pct: number;
  retail_est_price_per_kg: number;
  buyer_savings_pct: number;
  harvest_date: string | null;
  available_from: string | null;
  availability_status: string;
  days_until_available: number;
  photos: string[];
  photo_geo_lat?: number | null;
  photo_geo_lng?: number | null;
  report_count?: number;
  description: string | null;
  distance_km: number | null;
  status: string;
  created_at: string | null;
  seller: UserPublic;
}

export interface PastDealSummary {
  crop_name: string;
  qty_kg: number;
  price_per_kg: number;
  completed_at: string;
}

export interface PublicReviewOut {
  buyer_name: string;
  stars: number;
  review_text: string | null;
  created_at: string;
}

export interface UserPublicProfileResponse {
  user: UserPublic;
  recent_listings: ListingOut[];
  past_deals_summary: PastDealSummary[];
  reviews: PublicReviewOut[];
}

export interface PriceSuggestionOut {
  crop: string;
  mandi_ref_price_per_kg: number;
  middleman_est_price_per_kg: number;
  suggested_min_price_per_kg: number;
  suggested_max_price_per_kg: number;
  demand_trend: string;
  advisory: string;
}

export interface VoiceListingParseResponse {
  crop_name: string;
  category: string;
  quantity: number | null;
  unit: UnitType | string;
  price: number | null;
  price_unit: UnitType | string;
  confidence: number;
}

export interface MessageOut {
  id: string;
  chat_id: string;
  sender_id: string;
  message_type: "text" | "offer" | "call_signal" | "system" | "voice_note" | "photo" | string;
  content: string;
  source_lang: string;
  media_url?: string | null;
  media_type?: "audio" | "image" | string | null;
  offer_qty_kg: number | null;
  offer_price_per_kg: number | null;
  offer_status: "pending" | "accepted" | "rejected" | null;
  created_at: string;
}

export interface ChatDetailOut {
  chat_id: string;
  listing: ListingOut;
  other_user: UserPublic;
  messages: MessageOut[];
}

export interface ChatSummaryOut {
  chat_id: string;
  listing_id: string;
  crop_name: string;
  other_user: UserPublic;
  last_message_at: string;
  last_message: string | null;
}

export interface DealOut {
  id: string;
  listing_id: string;
  chat_id: string;
  buyer_id: string;
  seller_id: string;
  agreed_qty_kg: number;
  agreed_price_per_kg: number;
  total_amount: number;
  escrow_status: string;
  payment_protection_status?: string;
  deal_status: string;
  workflow_state?: string;
  current_version_no?: number;
  buyer_confirmed?: boolean;
  seller_confirmed?: boolean;
  share_phone_after_accept?: boolean;
  is_rated: boolean;
  created_at: string;
}

export interface DealVersionOut {
  id: string;
  deal_id: string;
  version_no: number;
  proposed_by: string;
  qty_kg: number;
  price_per_kg: number;
  pickup_location: string | null;
  delivery_date: string | null;
  terms_json: string;
  created_at: string;
}

export interface DealEventOut {
  id: string;
  deal_id: string;
  actor_id: string;
  from_state: string | null;
  to_state: string;
  note: string | null;
  created_at: string;
}

export interface DealDetailOut extends DealOut {
  versions: DealVersionOut[];
  events: DealEventOut[];
  partner_phone_revealed: string | null;
  is_sandbox_payment: boolean;
}

export interface VehicleOut {
  id: string;
  owner_id: string;
  owner_name: string | null;
  vehicle_type: string;
  vehicle_number: string | null;
  capacity_kg: number;
  route_from_district: string;
  route_to_district: string;
  available_date: string;
  rate_per_km: number;
  allow_shared_load: boolean;
  wait_minutes_limit: number;
  status: string;
  created_at: string;
}

export interface VehicleBookingOut {
  id: string;
  vehicle_id: string;
  deal_id: string | null;
  pool_order_id: string | null;
  shipper_id: string;
  load_mode: string;
  cargo_qty_kg: number;
  distance_km: number;
  quintal_km: number;
  allocated_fare: number;
  fare_share_ratio: number;
  buyer_loading_quality_ok: boolean | null;
  loading_measured_kg: number | null;
  loading_notes: string | null;
  wait_status: string;
  reschedule_reason: string | null;
  created_at: string;
}

export interface BuyerPoolLotItem extends FarmerLotItem {
  agreed_amount: number;
  loaded_qty_kg: number;
  shortfall_kg: number;
  leftover_amount: number;
  aadhaar_payout_mode?: string;
}

export interface BuyerPoolSettlementGroup {
  pool_order_id: string;
  crop_name: string;
  pool_status: string;
  required_qty_kg: number;
  total_estimated_landed_cost: number;
  payment_deposited: boolean;
  payment: PaymentTransactionItem | null;
  lots: BuyerPoolLotItem[];
}

export interface LogisticsEstimateResponse {
  distance_km: number;
  vehicle_type: VehicleType | string;
  estimated_cost: number;
  cost_payer: CostPayerType | string;
}

export interface LogisticsOut {
  id: string;
  deal_id: string;
  pickup_address: string;
  drop_address: string;
  distance_km: number;
  vehicle_type: VehicleType | string;
  transport_cost: number;
  cost_payer: CostPayerType | string;
  delivery_status: DeliveryStatusType | string;
  updated_at: string;
}

export interface RatingCreateResponse {
  rating_id: string;
  seller_avg_rating: number;
  seller_trust_score: number;
}

export interface AdminOverview {
  total_users: number;
  farmers_count: number;
  buyers_count: number;
  verified_kyc_count: number;
  pending_kyc_count: number;
  suspended_users_count: number;
  total_listings: number;
  active_listings: number;
  total_volume_kg: number;
  total_deals: number;
  locked_deals: number;
  completed_deals: number;
  total_gmv: number;
  escrow_held_amount: number;
  escrow_released_amount: number;
  extra_farmer_income: number;
  logistics_total_cost: number;
  logistics_counts: Record<string, number>;
  avg_platform_rating: number;
  total_ratings: number;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string | null;
  phone_masked: string | null;
  role: string;
  district: string;
  state: string;
  is_active: boolean;
  is_aadhaar_verified: boolean;
  kyc_status: string;
  kyc_notes: string | null;
  masked_aadhaar: string | null;
  has_kyc_photo: boolean;
  trust_score: number;
  avg_rating: number;
  total_sold_kg: number;
  total_deals: number;
  created_at: string;
}

export interface AdminDealItem {
  id: string;
  crop_name: string;
  buyer_name: string;
  seller_name: string;
  agreed_qty_kg: number;
  agreed_price_per_kg: number;
  total_amount: number;
  escrow_status: string;
  deal_status: string;
  is_rated: boolean;
  created_at: string;
  logistics: {
    id: string;
    vehicle_type: string;
    distance_km: number;
    transport_cost: number;
    delivery_status: string;
    pickup_address: string;
    drop_address: string;
  } | null;
}

export interface AdminMandiPriceItem {
  crop_key: string;
  display_name: string;
  category: CategoryType | string;
  mandi_price_per_kg: number;
  demand_trend: "high" | "moderate" | "stable" | string;
  source: string;
}

export type WeightUnit = "kg" | "quintal" | "ton";
export type PoolStrategy = "lowest_cost" | "closest" | "fastest";

export interface PoolMatchAllocation {
  listing_id: string;
  farmer_id: string;
  farmer_name: string;
  farmer_district: string;
  is_aadhaar_verified: boolean;
  verification_tier?: string;
  trust_score: number;
  avg_rating: number;
  quality_grade: string;
  available_qty_kg: number;
  allocated_qty_kg: number;
  unit_price_per_kg: number;
  distance_km: number;
  est_transport_share: number;
  estimated_spoilage_loss?: number;
  landed_unit_cost: number;
  landed_per_quintal?: number;
  ranking_score?: number;
  harvest_date: string | null;
  available_from: string | null;
  availability_status: string;
}

export interface PoolCombination {
  strategy: PoolStrategy;
  label: string;
  is_confirmed: boolean;
  fulfillable_qty_kg: number;
  shortfall_kg: number;
  farmer_count: number;
  weighted_avg_price_per_kg: number;
  estimated_transport_cost: number;
  handling_charges: number;
  estimated_spoilage_loss?: number;
  split_penalty_amount?: number;
  platform_fee?: number;
  landed_per_quintal?: number;
  total_estimated_landed_cost: number;
  allocations: PoolMatchAllocation[];
}

export interface PoolOfferItem {
  id: string;
  pool_order_id: string;
  listing_id: string;
  farmer_id: string;
  farmer_name: string | null;
  farmer_district: string | null;
  is_aadhaar_verified: boolean;
  trust_score: number;
  quality_grade: string;
  requested_qty_kg: number;
  offered_price_per_kg: number;
  accepted_qty_kg: number;
  farmer_counter_price_per_kg: number | null;
  distance_km: number | null;
  is_replacement: boolean;
  replaces_offer_id: string | null;
  material_change_flag: boolean;
  material_change_reason: string | null;
  buyer_approved_change: boolean;
  status: string;
  response_deadline: string;
  farmer_note: string | null;
  responded_at: string | null;
}

export interface FarmerIncomingOffer extends PoolOfferItem {
  crop_name: string;
  required_grade: string;
  delivery_district: string;
  delivery_state: string;
  required_delivery_date: string;
  negotiation_enabled: boolean;
  buyer_name: string;
  buyer_order_ref: string;
}

export interface PoolActivityItem {
  id: string;
  audience: string;
  event_type: string;
  message: string;
  created_at: string;
}

export interface LotDisputeItem {
  id: string;
  lot_id: string;
  reason: string;
  buyer_comments: string | null;
  farmer_response: string | null;
  resolution_type: string;
  proposed_price_per_kg: number | null;
  buyer_agreed: boolean;
  farmer_agreed: boolean;
  approved_adjustment_amount: number;
  final_resolution: string | null;
  status: string;
  created_at: string;
}

export interface FarmerSettlementItem {
  id: string;
  lot_id: string;
  pool_order_id: string;
  farmer_id: string;
  gross_accepted_amount: number;
  approved_deductions: number;
  platform_commission: number;
  taxes_and_charges: number;
  provider_fee: number;
  net_payable_amount: number;
  payout_reference: string | null;
  is_simulated: boolean;
  status: string;
  settled_at: string | null;
  created_at: string;
}

export interface FarmerLotItem {
  id: string;
  pool_order_id: string;
  pool_offer_id: string;
  buyer_id: string;
  farmer_id: string;
  farmer_name: string | null;
  buyer_name: string | null;
  is_aadhaar_verified: boolean;
  listing_id: string;
  crop_name: string;
  agreed_qty_kg: number;
  agreed_price_per_kg: number;
  agreed_grade: string;
  delivery_deadline: string;
  delivery_status: string;
  delivered_qty_kg: number | null;
  weighment_slip_no: string | null;
  weighment_details: string | null;
  delivered_at: string | null;
  evidence_photos: string[];
  buyer_acknowledged: boolean;
  quality_status: string;
  accepted_qty_kg: number;
  rejected_qty_kg: number;
  rejection_reason: string | null;
  inspection_notes: string | null;
  settlement_status: string;
  is_replacement_lot: boolean;
  replaces_lot_id: string | null;
  dispute: LotDisputeItem | null;
  settlement: FarmerSettlementItem | null;
}

export interface PaymentTransactionItem {
  id: string;
  pool_order_id: string;
  provider_name: string;
  is_simulated: boolean;
  provider_order_ref: string;
  provider_payment_ref: string | null;
  subtotal_produce_amount: number;
  transport_charges: number;
  handling_charges: number;
  other_charges: number;
  total_payable_amount: number;
  refunded_amount: number;
  currency: string;
  status: string;
  webhook_signature_verified: boolean;
  created_at: string;
}

export interface PoolOrderDetail {
  id: string;
  buyer_id: string;
  buyer_name: string | null;
  crop_name: string;
  category: string;
  required_qty_kg: number;
  original_qty: number;
  original_unit: string;
  max_price_per_kg: number;
  required_grade: string;
  delivery_address: string;
  delivery_district: string;
  delivery_state: string;
  max_distance_km: number;
  required_delivery_date: string;
  specifications: string | null;
  strategy: PoolStrategy | string;
  negotiation_enabled: boolean;
  lead_aggregator_id?: string | null;
  lead_aggregator_name?: string | null;
  secured_qty_kg: number;
  remaining_qty_kg: number;
  participating_farmers_count: number;
  weighted_avg_price_per_kg: number;
  estimated_transport_cost: number;
  handling_charges: number;
  estimated_spoilage_loss?: number;
  split_penalty_amount?: number;
  platform_fee: number;
  total_estimated_landed_cost: number;
  status: string;
  needs_buyer_decision: boolean;
  decision_reason: string | null;
  diagnostics?: string | null;
  expires_at: string;
  created_at: string;
  combinations: PoolCombination[];
  offers: PoolOfferItem[];
  lots: FarmerLotItem[];
  payment: PaymentTransactionItem | null;
  activities: PoolActivityItem[];
}

export interface PoolPaymentSummary {
  pool_order_id: string;
  provider_name: string;
  is_simulated: boolean;
  compliance_notice: string;
  farmer_breakdown: {
    lot_id: string;
    farmer_id: string;
    farmer_name: string;
    agreed_qty_kg: number;
    agreed_price_per_kg: number;
    produce_amount: number;
  }[];
  subtotal_produce_amount: number;
  transport_charges: number;
  handling_charges: number;
  other_charges: number;
  total_payable_amount: number;
  existing_payment: PaymentTransactionItem | null;
}

export interface FarmerSettlementDashboard {
  total_completed_sales_kg: number;
  total_amount_earned: number;
  amount_pending_delivery: number;
  amount_awaiting_acceptance: number;
  amount_eligible_for_settlement: number;
  amount_paid: number;
  disputed_amount: number;
  transactions: {
    settlement_id: string;
    lot_id: string;
    pool_order_id: string;
    crop_name: string;
    buyer_name: string;
    agreed_qty_kg: number;
    accepted_qty_kg: number;
    rejected_qty_kg: number;
    agreed_price_per_kg: number;
    delivery_status: string;
    quality_status: string;
    gross_accepted_amount: number;
    approved_deductions: number;
    platform_commission: number;
    taxes_and_charges: number;
    provider_fee: number;
    net_payable_amount: number;
    payout_reference: string | null;
    is_simulated: boolean;
    status: string;
    settled_at: string | null;
  }[];
}

export interface AdminPoolItem {
  id: string;
  buyer_name: string;
  crop_name: string;
  required_qty_kg: number;
  secured_qty_kg: number;
  weighted_avg_price_per_kg: number;
  total_estimated_landed_cost: number;
  status: string;
  lots_count: number;
  payment_ref: string | null;
  payment_status: string;
  is_simulated: boolean;
  created_at: string;
}

export interface AdminAuditLogItem {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: string | null;
  created_at: string;
}

export interface CopilotDraftState {
  intent: string | null;
  crop_name: string | null;
  category: string | null;
  quantity: number | null;
  unit: string;
  price: number | null;
  price_unit: string;
  harvest_date: string | null;
  quality_grade: string;
  delivery_district: string | null;
  photos: string[];
  awaiting_field: string | null;
  confirmed: boolean;
}

export interface CopilotActionCard {
  title: string;
  subtitle: string;
  href: string;
  badge: string | null;
  photo_url?: string | null;
  action_type: string;
  payload: Record<string, unknown> | null;
}

export interface CopilotChatResponse {
  reply_text: string;
  spoken_text: string;
  detected_intent: string;
  draft: CopilotDraftState;
  navigate_to: string | null;
  action_taken: string | null;
  cards: CopilotActionCard[];
  suggestions: string[];
  requires_auth: boolean;
  price_warning: string | null;
}

