import type {
  AuthResponse,
  ChatDetailOut,
  ChatSummaryOut,
  CostPayerType,
  DealOut,
  DeliveryStatusType,
  ListingOut,
  LogisticsEstimateResponse,
  LogisticsOut,
  MessageOut,
  PriceSuggestionOut,
  RatingCreateResponse,
  UserMe,
  UserPublicProfileResponse,
  VehicleType,
  VoiceListingParseResponse,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000";

export const WS_BASE_URL =
  process.env.NEXT_PUBLIC_WS_BASE_URL?.replace(/\/$/, "") || "ws://localhost:8000";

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
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("data:")) {
    return path;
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

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!res.ok) {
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
}

export async function fetchListings(params: ListingsFilterParams = {}): Promise<ListingOut[]> {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.listing_type) sp.set("listing_type", params.listing_type);
  if (params.category && params.category !== "all") sp.set("category", params.category);
  if (params.min_qty && params.min_qty > 0) sp.set("min_qty", String(params.min_qty));
  if (params.max_price && params.max_price > 0) sp.set("max_price", String(params.max_price));
  if (params.unit) sp.set("unit", params.unit);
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

