export interface AdminUserProfile {
  id: string;
  name: string;
  email: string | null;
  role: string;
  district: string;
  state: string;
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
  avg_platform_rating: number;
  total_ratings: number;
  new_users_24h: number;
  total_pools: number;
  open_disputes_count: number;
  eligible_payouts_count: number;
  eligible_payouts_amount: number;
  paid_payouts_amount: number;
}

export interface AdminSecurityStatus {
  scoped_jwt_enabled: boolean;
  mandatory_2fa_enabled: boolean;
  token_ttl_minutes: number;
  max_failed_attempts: number;
  lockout_minutes: number;
  ip_allowlist_configured: boolean;
  failed_logins_total: number;
  lockout_events_total: number;
  kyc_photo_views_total: number;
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
  registration_ip: string | null;
  last_login_ip: string | null;
  device_type: string | null;
  device_model: string | null;
  device_os: string | null;
  device_browser: string | null;
  last_login_at: string | null;
  is_new_today: boolean;
  created_at: string;
}

export interface AdminChatOverviewItem {
  id: string;
  crop_name: string;
  buyer_name: string;
  seller_name: string;
  messages_count: number;
  last_message_preview: string | null;
  last_message_at: string;
}

export interface AdminListingItem {
  id: string;
  listing_type: string;
  crop_name: string;
  category: string;
  quality_grade: string;
  quantity_kg: number;
  price_per_kg: number;
  available_from: string | null;
  availability_status: string;
  photos: string[];
  status: string;
  seller: { id: string; name: string; district: string; state: string };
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
  logistics: {
    id: string;
    vehicle_type: string;
    distance_km: number;
    transport_cost: number;
    delivery_status: string;
  } | null;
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
}

export interface FarmerLotItem {
  id: string;
  pool_order_id: string;
  farmer_name: string | null;
  buyer_name: string | null;
  crop_name: string;
  agreed_qty_kg: number;
  agreed_price_per_kg: number;
  delivery_status: string;
  quality_status: string;
  settlement_status: string;
  weighment_slip_no: string | null;
  evidence_photos: string[];
  dispute: {
    id: string;
    reason: string;
    status: string;
    final_resolution: string | null;
  } | null;
  settlement: {
    id: string;
    gross_accepted_amount: number;
    net_payable_amount: number;
    payout_reference: string | null;
    is_simulated: boolean;
    status: string;
  } | null;
}

export interface AdminMandiPriceItem {
  crop_key: string;
  display_name: string;
  category: string;
  mandi_price_per_kg: number;
  demand_trend: string;
  source: string;
}

export interface AdminAuditLogItem {
  id: string;
  actor_id: string | null;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details_json: string | null;
  created_at: string;
}
