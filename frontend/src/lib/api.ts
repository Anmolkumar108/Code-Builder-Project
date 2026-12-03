import type {
  AdminAuditLogItem,
  AdminDealItem,
  AdminMandiPriceItem,
  AdminOverview,
  AdminPoolItem,
  AdminUserItem,
  AuthResponse,
  ChatDetailOut,
  ChatSummaryOut,
  CopilotChatResponse,
  CopilotDraftState,
  CostPayerType,
  DealOut,
  DeliveryStatusType,
  FarmerIncomingOffer,
  FarmerLotItem,
  FarmerSettlementDashboard,
  ListingOut,
  LogisticsEstimateResponse,
  LogisticsOut,
  MessageOut,
  PaymentTransactionItem,
  PoolOfferItem,
  PoolOrderDetail,
  PoolPaymentSummary,
  PoolStrategy,
  PriceSuggestionOut,
  RatingCreateResponse,
  SendOtpResponse,
  UserMe,
  UserPublicProfileResponse,
  VehicleType,
  VerifyOtpResponse,
  VoiceListingParseResponse,
  WeightUnit,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000";

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_BASE_URL?.replace(/\/$/, "") ||
  API_BASE_URL.replace(/^https:\/\//i, "wss://").replace(/^http:\/\//i, "ws://");

const TOKEN_KEY = "kisansetu_token";
const USER_KEY = "kisansetu_user";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): UserMe | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserMe;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: UserMe): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("kisansetu-auth-changed"));
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event("kisansetu-auth-changed"));
}

export function resolveMediaUrl(path?: string | null): string {
  if (!path) return "";
  const lower = path.trim().toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    return path;
  }
  if (
    lower.startsWith("data:image/png;") ||
    lower.startsWith("data:image/jpeg;") ||
    lower.startsWith("data:image/jpg;") ||
    lower.startsWith("data:image/webp;")
  ) {
    return path;
  }
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return "";
  }
  if (path.startsWith("/")) {
    return `${API_BASE_URL}${path}`;
  }
  return `${API_BASE_URL}/${path}`;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function fetchWithColdStartRetry(
  url: string,
  options: RequestInit,
  retries = 2
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, options);
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
        continue;
      }
    }
  }
  throw lastErr instanceof Error
    ? new Error("Backend server is waking up (~30s on free hosting) or the image/request connection timed out. Please retry.")
    : new Error("Network error reaching backend server");
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const method = (init.method || "GET").toUpperCase();
  const maxRetries = method === "GET" ? 3 : 0;
  const res = await fetchWithColdStartRetry(
    `${API_BASE_URL}${path}`,
    {
      ...init,
      headers,
    },
    maxRetries
  );

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/")) {
      clearAuthSession();
    }
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") {
        detail = body.detail;
      } else if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
        detail = body.detail[0].msg;
      }
    } catch {
      // ignore non-json error bodies
    }
    throw new ApiError(res.status, detail);
  }

  return (await res.json()) as T;
}

export async function loginUser(identifier: string, password: string): Promise<AuthResponse> {
  return apiFetch<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });
}

export async function registerUser(formData: FormData): Promise<AuthResponse> {
  return apiFetch<AuthResponse>("/api/auth/register", {
    method: "POST",
    body: formData,
  });
}

export async function sendOtp(payload: {
  identifier: string;
  channel: "phone" | "email";
  purpose: "register" | "reset_password";
}): Promise<SendOtpResponse> {
  return apiFetch<SendOtpResponse>("/api/auth/send-otp", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyOtp(payload: {
  identifier: string;
  channel: "phone" | "email";
  purpose: "register" | "reset_password";
  otp: string;
}): Promise<VerifyOtpResponse> {
  return apiFetch<VerifyOtpResponse>("/api/auth/verify-otp", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function resetPasswordWithOtp(payload: {
  identifier: string;
  channel: "phone" | "email";
  otp_token: string;
  new_password: string;
}): Promise<{ reset: boolean; message: string }> {
  return apiFetch<{ reset: boolean; message: string }>("/api/auth/forgot-password/reset", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchMe(): Promise<UserMe> {
  return apiFetch<UserMe>("/api/users/me");
}

export async function submitKyc(aadhaarNumber: string, aadhaarPhoto?: File | null) {
  const fd = new FormData();
  fd.append("aadhaar_number", aadhaarNumber);
  if (aadhaarPhoto) {
    fd.append("aadhaar_photo", aadhaarPhoto);
  }
  return apiFetch<{ is_aadhaar_verified: boolean; masked_aadhaar: string; trust_score: number }>(
    "/api/users/me/kyc",
    {
      method: "POST",
      body: fd,
    }
  );
}

export async function updateMyLanguage(preferred_language: string) {
  return apiFetch<{ preferred_language: string }>("/api/users/me/language", {
    method: "PATCH",
    body: JSON.stringify({ preferred_language }),
  });
}

export async function fetchUserPublicProfile(userId: string): Promise<UserPublicProfileResponse> {
  return apiFetch<UserPublicProfileResponse>(`/api/users/${encodeURIComponent(userId)}/public`);
}

export interface ListingsFilterParams {
  q?: string;
  listing_type?: "sell" | "buy" | "all";
  category?: string;
  min_qty?: number;
  max_price?: number;
  unit?: "kg" | "quintal";
  lat?: number;
  lng?: number;
  availability?: "all" | "available_now" | "upcoming";
}

export async function fetchListings(params: ListingsFilterParams = {}): Promise<ListingOut[]> {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.listing_type) sp.set("listing_type", params.listing_type);
  if (params.category && params.category !== "all") sp.set("category", params.category);
  if (params.min_qty && params.min_qty > 0) sp.set("min_qty", String(params.min_qty));
  if (params.max_price && params.max_price > 0) sp.set("max_price", String(params.max_price));
  if (params.unit) sp.set("unit", params.unit);
  if (params.availability && params.availability !== "all") {
    sp.set("availability", params.availability);
  }
  if (params.lat !== undefined && params.lng !== undefined) {
    sp.set("lat", String(params.lat));
    sp.set("lng", String(params.lng));
  }
  const qs = sp.toString();
  const data = await apiFetch<{ items: ListingOut[] }>(`/api/listings${qs ? `?${qs}` : ""}`);
  return data.items;
}

export async function fetchListingDetail(
  listingId: string,
  lat?: number,
  lng?: number
): Promise<ListingOut> {
  const sp = new URLSearchParams();
  if (lat !== undefined && lng !== undefined) {
    sp.set("lat", String(lat));
    sp.set("lng", String(lng));
  }
  const qs = sp.toString();
  return apiFetch<ListingOut>(
    `/api/listings/${encodeURIComponent(listingId)}${qs ? `?${qs}` : ""}`
  );
}

export async function createListing(formData: FormData): Promise<ListingOut> {
  return apiFetch<ListingOut>("/api/listings", {
    method: "POST",
    body: formData,
  });
}

export async function suggestCropPrice(
  crop: string,
  district?: string
): Promise<PriceSuggestionOut> {
  const sp = new URLSearchParams({ crop });
  if (district) sp.set("district", district);
  return apiFetch<PriceSuggestionOut>(`/api/prices/suggest?${sp.toString()}`);
}

export async function parseVoiceListing(
  transcript: string,
  language: string
): Promise<VoiceListingParseResponse> {
  return apiFetch<VoiceListingParseResponse>("/api/ai/parse-voice-listing", {
    method: "POST",
    body: JSON.stringify({ transcript, language }),
  });
}

export async function translateText(text: string, target_lang: string): Promise<string> {
  const res = await apiFetch<{ translated_text: string; target_lang: string }>("/api/ai/translate", {
    method: "POST",
    body: JSON.stringify({ text, target_lang }),
  });
  return res.translated_text;
}

export async function listMyChats(): Promise<ChatSummaryOut[]> {
  return apiFetch<ChatSummaryOut[]>("/api/chats");
}

export async function getOrCreateChat(listing_id: string): Promise<ChatDetailOut> {
  return apiFetch<ChatDetailOut>("/api/chats", {
    method: "POST",
    body: JSON.stringify({ listing_id }),
  });
}

export async function fetchChatDetail(chatId: string): Promise<ChatDetailOut> {
  return apiFetch<ChatDetailOut>(`/api/chats/${encodeURIComponent(chatId)}`);
}

export async function sendChatMessageRest(
  chatId: string,
  payload: {
    message_type: "text" | "offer" | "call_signal";
    content: string;
    source_lang?: string;
    offer_qty_kg?: number;
    offer_price_per_kg?: number;
  }
): Promise<MessageOut> {
  return apiFetch<MessageOut>(`/api/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function requestMaskedCall(chatId: string, note?: string): Promise<MessageOut> {
  return apiFetch<MessageOut>(`/api/chats/${encodeURIComponent(chatId)}/call-request`, {
    method: "POST",
    body: JSON.stringify({ note: note || null }),
  });
}

export async function respondToOffer(
  chatId: string,
  messageId: string,
  action: "accepted" | "rejected"
): Promise<MessageOut> {
  return apiFetch<MessageOut>(
    `/api/chats/${encodeURIComponent(chatId)}/offers/${encodeURIComponent(messageId)}/respond`,
    {
      method: "POST",
      body: JSON.stringify({ action }),
    }
  );
}

export async function listMyDeals(): Promise<DealOut[]> {
  return apiFetch<DealOut[]>("/api/deals");
}

export async function lockDeal(payload: {
  chat_id: string;
  listing_id: string;
  agreed_qty_kg: number;
  agreed_price_per_kg: number;
}): Promise<DealOut> {
  return apiFetch<DealOut>("/api/deals", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function completeDeal(dealId: string): Promise<DealOut> {
  return apiFetch<DealOut>(`/api/deals/${encodeURIComponent(dealId)}/complete`, {
    method: "POST",
  });
}

export async function estimateLogistics(payload: {
  deal_id: string;
  vehicle_type: VehicleType;
  cost_payer: CostPayerType;
}): Promise<LogisticsEstimateResponse> {
  return apiFetch<LogisticsEstimateResponse>("/api/logistics/estimate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function bookLogistics(payload: {
  deal_id: string;
  vehicle_type: VehicleType;
  cost_payer: CostPayerType;
}): Promise<LogisticsOut> {
  return apiFetch<LogisticsOut>("/api/logistics/book", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getLogisticsByDeal(dealId: string): Promise<LogisticsOut> {
  return apiFetch<LogisticsOut>(`/api/logistics/deal/${encodeURIComponent(dealId)}`);
}

export async function updateLogisticsStatus(
  logisticsId: string,
  delivery_status: DeliveryStatusType
): Promise<LogisticsOut> {
  return apiFetch<LogisticsOut>(`/api/logistics/${encodeURIComponent(logisticsId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ delivery_status }),
  });
}

export async function submitRating(payload: {
  deal_id: string;
  stars: number;
  review_text?: string;
}): Promise<RatingCreateResponse> {
  return apiFetch<RatingCreateResponse>("/api/ratings", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return apiFetch<AdminOverview>("/api/admin/overview");
}

export async function fetchAdminUsers(): Promise<AdminUserItem[]> {
  const res = await apiFetch<{ items: AdminUserItem[] }>("/api/admin/users");
  return res.items;
}

export async function fetchAdminKycPhotoBlobUrl(userId: string): Promise<string> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/api/admin/kyc-photo/${encodeURIComponent(userId)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(res.status, "Unable to load KYC photo");
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function adminReviewKyc(
  userId: string,
  action: "approve" | "reject",
  notes?: string
) {
  return apiFetch<{
    user_id: string;
    is_aadhaar_verified: boolean;
    kyc_status: string;
    trust_score: number;
  }>(`/api/admin/users/${encodeURIComponent(userId)}/kyc`, {
    method: "PATCH",
    body: JSON.stringify({ action, notes: notes || null }),
  });
}

export async function adminToggleUserStatus(userId: string, is_active: boolean) {
  return apiFetch<{ user_id: string; is_active: boolean }>(
    `/api/admin/users/${encodeURIComponent(userId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ is_active }),
    }
  );
}

export async function fetchAdminListings(): Promise<ListingOut[]> {
  const res = await apiFetch<{ items: ListingOut[] }>("/api/admin/listings");
  return res.items;
}

export async function adminUpdateListingStatus(
  listingId: string,
  status: "active" | "paused" | "sold_out"
) {
  return apiFetch<{ listing_id: string; status: string }>(
    `/api/admin/listings/${encodeURIComponent(listingId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }
  );
}

export async function adminDeleteListing(listingId: string) {
  return apiFetch<{ deleted: boolean; listing_id: string }>(
    `/api/admin/listings/${encodeURIComponent(listingId)}`,
    { method: "DELETE" }
  );
}

export async function fetchAdminDeals(): Promise<AdminDealItem[]> {
  const res = await apiFetch<{ items: AdminDealItem[] }>("/api/admin/deals");
  return res.items;
}

export async function adminUpdateEscrow(
  dealId: string,
  escrow_status: "held" | "released" | "disputed"
) {
  return apiFetch<{ deal_id: string; escrow_status: string; deal_status: string }>(
    `/api/admin/deals/${encodeURIComponent(dealId)}/escrow`,
    {
      method: "PATCH",
      body: JSON.stringify({ escrow_status }),
    }
  );
}

export async function adminUpdateLogisticsStatus(
  logisticsId: string,
  delivery_status: DeliveryStatusType
) {
  return apiFetch<{ logistics_id: string; delivery_status: string }>(
    `/api/admin/logistics/${encodeURIComponent(logisticsId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ delivery_status }),
    }
  );
}

export async function fetchAdminMandiPrices(): Promise<AdminMandiPriceItem[]> {
  const res = await apiFetch<{ items: AdminMandiPriceItem[] }>("/api/admin/mandi-prices");
  return res.items;
}

export async function adminUpsertMandiPrice(payload: {
  crop_key: string;
  display_name: string;
  category: string;
  mandi_price_per_kg: number;
  demand_trend: string;
}): Promise<AdminMandiPriceItem> {
  return apiFetch<AdminMandiPriceItem>("/api/admin/mandi-prices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ------------------ SMART SUPPLY POOLING ------------------

export async function createPoolOrder(payload: {
  crop_name: string;
  category?: "vegetables" | "grains" | "fruits" | "spices" | "pulses";
  required_qty: number;
  unit: WeightUnit;
  max_price: number;
  price_unit: WeightUnit;
  required_grade: "A" | "B" | "Organic" | "any";
  delivery_address: string;
  delivery_district: string;
  delivery_state: string;
  delivery_lat?: number;
  delivery_lng?: number;
  max_distance_km: number;
  required_delivery_date: string;
  specifications?: string;
  strategy: PoolStrategy;
  negotiation_enabled: boolean;
  offer_timeout_minutes: number;
  auto_send_offers: boolean;
}): Promise<PoolOrderDetail> {
  return apiFetch<PoolOrderDetail>("/api/pools", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchMyPoolOrders(): Promise<PoolOrderDetail[]> {
  return apiFetch<PoolOrderDetail[]>("/api/pools/my");
}

export async function fetchPoolOrderDetail(poolId: string): Promise<PoolOrderDetail> {
  return apiFetch<PoolOrderDetail>(`/api/pools/${encodeURIComponent(poolId)}`);
}

export async function sendPoolOffers(
  poolId: string,
  strategy: PoolStrategy,
  offerTimeoutMinutes = 720,
  maxPricePerKg?: number,
  maxDistanceKm?: number
): Promise<PoolOrderDetail> {
  const sp = new URLSearchParams({
    strategy,
    offer_timeout_minutes: String(offerTimeoutMinutes),
  });
  if (maxPricePerKg !== undefined && maxPricePerKg > 0) {
    sp.set("max_price_per_kg", String(maxPricePerKg));
  }
  if (maxDistanceKm !== undefined && maxDistanceKm > 0) {
    sp.set("max_distance_km", String(maxDistanceKm));
  }
  return apiFetch<PoolOrderDetail>(
    `/api/pools/${encodeURIComponent(poolId)}/send-offers?${sp.toString()}`,
    { method: "POST" }
  );
}

export async function checkPoolTimeouts(poolId: string): Promise<PoolOrderDetail> {
  return apiFetch<PoolOrderDetail>(`/api/pools/${encodeURIComponent(poolId)}/check-timeouts`, {
    method: "POST",
  });
}

export async function approvePoolMaterialChange(
  poolId: string,
  offer_id: string,
  approve: boolean
): Promise<PoolOrderDetail> {
  return apiFetch<PoolOrderDetail>(`/api/pools/${encodeURIComponent(poolId)}/approve-change`, {
    method: "POST",
    body: JSON.stringify({ offer_id, approve }),
  });
}

export async function confirmPoolOrder(
  poolId: string,
  acceptPartial = false
): Promise<PoolOrderDetail> {
  return apiFetch<PoolOrderDetail>(
    `/api/pools/${encodeURIComponent(poolId)}/confirm?accept_partial=${acceptPartial}`,
    {
      method: "POST",
    }
  );
}

export async function cancelPoolOrder(poolId: string): Promise<PoolOrderDetail> {
  return apiFetch<PoolOrderDetail>(`/api/pools/${encodeURIComponent(poolId)}/cancel`, {
    method: "POST",
  });
}

export async function fetchFarmerPoolOffers(): Promise<FarmerIncomingOffer[]> {
  return apiFetch<FarmerIncomingOffer[]>("/api/pools/farmer-offers");
}

export async function respondToPoolOffer(
  offerId: string,
  payload: {
    action: "accept" | "reject" | "partial" | "negotiate" | "withdraw";
    accepted_qty_kg?: number;
    counter_price_per_kg?: number;
    note?: string;
  }
): Promise<PoolOfferItem> {
  return apiFetch<PoolOfferItem>(`/api/pools/offers/${encodeURIComponent(offerId)}/respond`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function openPoolOfferChat(offerId: string): Promise<{ chat_id: string }> {
  return apiFetch<{ chat_id: string }>(`/api/pools/offers/${encodeURIComponent(offerId)}/chat`, {
    method: "POST",
  });
}

// ------------------ FARMER LOTS, QUALITY, DISPUTES & PAYMENTS ------------------

export async function fetchFarmerMyLots(): Promise<FarmerLotItem[]> {
  return apiFetch<FarmerLotItem[]>("/api/lots/farmer/my");
}

export async function updateLotDelivery(
  lotId: string,
  payload: {
    delivery_status:
      | "order_accepted"
      | "preparing"
      | "ready_for_dispatch"
      | "dispatched"
      | "in_transit"
      | "delivered";
    delivered_qty_kg?: number;
    weighment_slip_no?: string;
    weighment_details?: string;
    evidence_photos?: string[];
  }
): Promise<FarmerLotItem> {
  return apiFetch<FarmerLotItem>(`/api/lots/${encodeURIComponent(lotId)}/delivery`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyLotQuality(
  lotId: string,
  payload: {
    quality_status: "under_inspection" | "accepted" | "partially_accepted" | "rejected" | "disputed";
    accepted_qty_kg?: number;
    rejection_reason?: string;
    inspection_notes?: string;
    buyer_acknowledged?: boolean;
  }
): Promise<FarmerLotItem> {
  return apiFetch<FarmerLotItem>(`/api/lots/${encodeURIComponent(lotId)}/verify-quality`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function resolveLotDispute(
  lotId: string,
  payload: {
    resolution_type: "replace_lot" | "mutual_price_adjustment" | "return_refund" | "admin_review";
    proposed_price_per_kg?: number;
    comment?: string;
  }
): Promise<FarmerLotItem> {
  return apiFetch<FarmerLotItem>(`/api/lots/${encodeURIComponent(lotId)}/dispute/resolve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function farmerConsentLotDispute(
  lotId: string,
  payload: { agree: boolean; response_note?: string }
): Promise<FarmerLotItem> {
  return apiFetch<FarmerLotItem>(`/api/lots/${encodeURIComponent(lotId)}/dispute/farmer-consent`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchPoolPaymentSummary(poolId: string): Promise<PoolPaymentSummary> {
  return apiFetch<PoolPaymentSummary>(`/api/payments/pool/${encodeURIComponent(poolId)}/summary`);
}

export async function initiatePoolPayment(
  poolId: string,
  idempotency_key: string
): Promise<PaymentTransactionItem> {
  return apiFetch<PaymentTransactionItem>(
    `/api/payments/pool/${encodeURIComponent(poolId)}/initiate`,
    {
      method: "POST",
      body: JSON.stringify({ idempotency_key, provider_name: "sandbox_pg" }),
    }
  );
}

export async function sandboxConfirmPayment(
  paymentId: string,
  simulate_outcome: "captured" | "failed",
  payment_method_label = "Sandbox UPI / Test Card"
): Promise<PaymentTransactionItem> {
  return apiFetch<PaymentTransactionItem>(
    `/api/payments/${encodeURIComponent(paymentId)}/sandbox-confirm`,
    {
      method: "POST",
      body: JSON.stringify({ simulate_outcome, payment_method_label }),
    }
  );
}

export async function fetchFarmerSettlementDashboard(): Promise<FarmerSettlementDashboard> {
  return apiFetch<FarmerSettlementDashboard>("/api/settlements/farmer/dashboard");
}

// ------------------ ADMIN POOLS, LOTS, DISPUTES & SETTLEMENTS ------------------

export async function fetchAdminPools(): Promise<AdminPoolItem[]> {
  const res = await apiFetch<{ items: AdminPoolItem[] }>("/api/admin/pools");
  return res.items;
}

export async function fetchAdminLots(): Promise<FarmerLotItem[]> {
  const res = await apiFetch<{ items: FarmerLotItem[] }>("/api/admin/lots");
  return res.items;
}

export async function adminResolveDispute(
  disputeId: string,
  payload: {
    resolution_notes: string;
    action: "approve_refund" | "release_to_farmer" | "apply_deduction";
    approved_deduction_amount?: number;
  }
) {
  return apiFetch<{ dispute_id: string; status: string; lot_settlement_status: string }>(
    `/api/admin/disputes/${encodeURIComponent(disputeId)}/resolve`,
    {
      method: "POST",
      body: JSON.stringify({
        resolution_notes: payload.resolution_notes,
        action: payload.action,
        approved_deduction_amount: payload.approved_deduction_amount ?? 0,
      }),
    }
  );
}

export async function adminTriggerSettlementPayout(
  settlementId: string,
  idempotency_key: string
) {
  return apiFetch<{
    settlement_id: string;
    status: string;
    payout_reference: string;
    net_payable_amount: number;
    is_simulated: boolean;
  }>(`/api/admin/settlements/${encodeURIComponent(settlementId)}/payout`, {
    method: "POST",
    body: JSON.stringify({ idempotency_key }),
  });
}

export async function fetchAdminAuditLogs(): Promise<AdminAuditLogItem[]> {
  const res = await apiFetch<{ items: AdminAuditLogItem[] }>("/api/admin/audit-logs");
  return res.items;
}

// ------------------ SAHAYAK AI COPILOT ------------------

export async function uploadCopilotPhoto(file: File): Promise<{ photo_url: string }> {
  const fd = new FormData();
  fd.append("photo", file);
  return apiFetch<{ photo_url: string }>("/api/ai/upload-photo", {
    method: "POST",
    body: fd,
  });
}

export async function sendAiCopilotMessage(payload: {
  message: string;
  language: string;
  current_path: string;
  attached_photos: string[];
  draft: CopilotDraftState | null;
}): Promise<CopilotChatResponse> {
  return apiFetch<CopilotChatResponse>("/api/ai/copilot", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchCropAutoPreview(
  crop: string,
  category?: string
): Promise<{ crop_name: string; category: string; photo_url: string }> {
  const sp = new URLSearchParams({ crop });
  if (category) sp.set("category", category);
  return apiFetch<{ crop_name: string; category: string; photo_url: string }>(
    `/api/ai/crop-preview?${sp.toString()}`
  );
}

// ------------------ DEAL WORKFLOW, FREIGHT, REPORTS & DPDP ------------------

export async function fetchDealDetail(dealId: string) {
  return apiFetch<import("./types").DealDetailOut>(`/api/deals/${encodeURIComponent(dealId)}/detail`);
}

export async function transitionDealState(
  dealId: string,
  payload: {
    action: "offer" | "counter" | "accept" | "start_delivery" | "mark_delivered" | "mark_paid" | "close" | "cancel" | "dispute";
    qty_kg?: number;
    price_per_kg?: number;
    pickup_location?: string;
    delivery_date?: string;
    share_phone_after_accept?: boolean;
    note?: string;
  }
) {
  return apiFetch<import("./types").DealDetailOut>(`/api/deals/${encodeURIComponent(dealId)}/transition`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function openDealSummaryHtml(dealId: string) {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE_URL}/api/deals/${encodeURIComponent(dealId)}/summary`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to load deal summary");
  const html = await res.text();
  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
}

export async function uploadChatMedia(chatId: string, file: File, mediaType: "audio" | "image", caption?: string) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("media_type", mediaType);
  if (caption) fd.append("caption", caption);
  return apiFetch<import("./types").MessageOut>(`/api/chats/${encodeURIComponent(chatId)}/media`, {
    method: "POST",
    body: fd,
  });
}

export async function reportListing(listingId: string, reason: string) {
  return apiFetch<{ id: string; status: string }>(`/api/listings/${encodeURIComponent(listingId)}/report`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function fetchVehicles(filters?: {
  from_district?: string;
  to_district?: string;
  load_mode?: string;
}) {
  const sp = new URLSearchParams();
  if (filters?.from_district) sp.set("from_district", filters.from_district);
  if (filters?.to_district) sp.set("to_district", filters.to_district);
  if (filters?.load_mode) sp.set("load_mode", filters.load_mode);
  const qs = sp.toString();
  return apiFetch<import("./types").VehicleOut[]>(`/api/logistics/vehicles${qs ? `?${qs}` : ""}`);
}

export async function createVehicleListing(payload: {
  vehicle_type: string;
  vehicle_number?: string;
  capacity_quintal: number;
  route_from_district: string;
  route_to_district: string;
  available_date: string;
  rate_per_km: number;
  allow_shared_load: boolean;
  wait_minutes_limit: number;
}) {
  return apiFetch<import("./types").VehicleOut>("/api/logistics/vehicles", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function bookVehicleFreight(
  vehicleId: string,
  payload: {
    cargo_qty_quintal: number;
    distance_km: number;
    load_mode: "full" | "shared";
    deal_id?: string;
    pool_order_id?: string;
  }
) {
  return apiFetch<import("./types").VehicleBookingOut>(
    `/api/logistics/vehicles/${encodeURIComponent(vehicleId)}/book`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function fetchMyVehicleBookings() {
  return apiFetch<import("./types").VehicleBookingOut[]>("/api/logistics/bookings/my");
}

export async function recordVehicleLoadingCheck(
  bookingId: string,
  payload: { quality_ok: boolean; measured_qty_kg: number; notes?: string }
) {
  return apiFetch<import("./types").VehicleBookingOut>(
    `/api/logistics/bookings/${encodeURIComponent(bookingId)}/loading-check`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function updateVehicleWaitStatus(
  bookingId: string,
  payload: { wait_status: "waiting" | "rescheduled" | "loaded"; reason: string }
) {
  return apiFetch<import("./types").VehicleBookingOut>(
    `/api/logistics/bookings/${encodeURIComponent(bookingId)}/wait-reschedule`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function deleteMyAccountDpdp() {
  return apiFetch<{ erased: boolean; dpdp_status: string }>("/api/users/me", {
    method: "DELETE",
  });
}

export async function uploadBusinessProof(file: File) {
  const fd = new FormData();
  fd.append("proof_doc", file);
  return apiFetch<{ verification_tier: string; trust_score: number }>("/api/users/me/business-proof", {
    method: "POST",
    body: fd,
  });
}

// ------------------ BUYER POOL LOT SETTLEMENT & LOADING ------------------

export async function fetchBuyerPoolLots(): Promise<{
  items: import("./types").BuyerPoolSettlementGroup[];
  is_sandbox: boolean;
}> {
  return apiFetch<{
    items: import("./types").BuyerPoolSettlementGroup[];
    is_sandbox: boolean;
  }>("/api/lots/buyer/my");
}

export async function buyerConfirmLotLoaded(
  lotId: string,
  payload: { loaded_qty_kg: number; notes?: string }
) {
  return apiFetch<import("./types").BuyerPoolLotItem>(
    `/api/lots/${encodeURIComponent(lotId)}/buyer-confirm-loading`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function triggerLotShortfallAction(
  lotId: string,
  action: "find_nearby_seller" | "refund_remaining"
) {
  return apiFetch<{
    action: string;
    shortfall_kg: number;
    replacement_offers_sent?: number;
    refunded_amount?: number;
    message: string;
  }>(`/api/lots/${encodeURIComponent(lotId)}/shortfall-action`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
}

