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
export type VehicleType = "auto" | "tata_ace" | "mini_truck";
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
  address_line: string;
  district: string;
  state: string;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  is_aadhaar_verified: boolean;
  trust_score: number;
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
  display_unit: UnitType | string;
  price_per_kg: number;
  price_per_quintal: number;
  min_order_kg: number;
  mandi_ref_price_per_kg: number;
  middleman_est_price_per_kg: number;
  farmer_gain_pct: number;
  retail_est_price_per_kg: number;
  buyer_savings_pct: number;
  harvest_date: string | null;
  photos: string[];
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
  message_type: "text" | "offer" | "call_signal" | "system" | string;
  content: string;
  source_lang: string;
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
  deal_status: string;
  is_rated: boolean;
  created_at: string;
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

