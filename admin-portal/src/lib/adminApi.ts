import type {
  AdminAuditLogItem,
  AdminChatOverviewItem,
  AdminDealItem,
  AdminListingItem,
  AdminMandiPriceItem,
  AdminOverview,
  AdminPoolItem,
  AdminSecurityStatus,
  AdminUserItem,
  AdminUserProfile,
  FarmerLotItem,
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000";

export const USER_APP_URL =
  process.env.NEXT_PUBLIC_USER_APP_URL?.replace(/\/$/, "") || "http://localhost:3000";

const TOKEN_KEY = "kisansetu_admin_token";
const USER_KEY = "kisansetu_admin_user";
const EXPIRY_KEY = "kisansetu_admin_expires_at";

export function getAdminToken(): string | null {
  if (typeof window === "undefined") return null;
  return sessionStorage.getItem(TOKEN_KEY);
}

export function getAdminUser(): AdminUserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AdminUserProfile) : null;
  } catch {
    return null;
  }
}

export function getAdminExpiryMs(): number {
  if (typeof window === "undefined") return 0;
  return Number(sessionStorage.getItem(EXPIRY_KEY) || "0");
}

export function saveAdminSession(
  token: string,
  user: AdminUserProfile,
  expiresInSeconds: number
) {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
  sessionStorage.setItem(EXPIRY_KEY, String(Date.now() + expiresInSeconds * 1000));
}

export function clearAdminSession() {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(EXPIRY_KEY);
}

export function resolveMediaUrl(path?: string | null): string {
  if (!path) return "";
  const lower = path.trim().toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) return path;
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("vbscript:")) {
    return "";
  }
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response | null = null;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      res = await fetch(`${API_BASE}${path}`, { ...init, headers });
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
    }
  }
  if (!res) {
    throw lastErr instanceof Error
      ? new Error("Backend server is waking up or unreachable. Wait 30s and try again.")
      : new Error("Network error reaching backend");
  }
  if (res.status === 401) {
    clearAdminSession();
    throw new Error("Admin session expired or revoked. Please sign in again.");
  }
  if (!res.ok) {
    let msg = `Error ${res.status}`;
    try {
      const err = await res.json();
      msg = err.detail || msg;
    } catch {
      // ignore json error
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export async function adminLoginStep1(identifier: string, password: string) {
  return adminFetch<{
    requires_2fa: boolean;
    identifier: string;
    delivered_via: string;
    expires_in_seconds: number;
    demo_otp: string | null;
  }>("/api/admin/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });
}

export async function adminVerify2FA(identifier: string, otp: string) {
  return adminFetch<{
    access_token: string;
    token_type: string;
    expires_in_seconds: number;
    user: AdminUserProfile;
  }>("/api/admin/auth/verify-otp", {
    method: "POST",
    body: JSON.stringify({ identifier, otp }),
  });
}

export async function adminLogoutServer() {
  try {
    await adminFetch("/api/admin/auth/logout", { method: "POST" });
  } finally {
    clearAdminSession();
  }
}

export const fetchOverview = () => adminFetch<AdminOverview>("/api/admin/overview");
export const fetchSecurityStatus = () => adminFetch<AdminSecurityStatus>("/api/admin/security/status");
export const fetchUsers = async () => (await adminFetch<{ items: AdminUserItem[] }>("/api/admin/users")).items;
export const fetchListings = async () => (await adminFetch<{ items: AdminListingItem[] }>("/api/admin/listings")).items;
export const fetchDeals = async () => (await adminFetch<{ items: AdminDealItem[] }>("/api/admin/deals")).items;
export const fetchPools = async () => (await adminFetch<{ items: AdminPoolItem[] }>("/api/admin/pools")).items;
export const fetchLots = async () => (await adminFetch<{ items: FarmerLotItem[] }>("/api/admin/lots")).items;
export const fetchMandi = async () => (await adminFetch<{ items: AdminMandiPriceItem[] }>("/api/admin/mandi-prices")).items;
export const fetchAuditLogs = async () => (await adminFetch<{ items: AdminAuditLogItem[] }>("/api/admin/audit-logs")).items;
export const fetchAdminChats = async () => (await adminFetch<{ items: AdminChatOverviewItem[] }>("/api/admin/chats")).items;

export const cancelAdminPool = (poolId: string) =>
  adminFetch<{ pool_id: string; status: string }>(`/api/admin/pools/${encodeURIComponent(poolId)}/cancel`, {
    method: "POST",
  });

export const deleteMandiOverride = (cropKey: string) =>
  adminFetch<{ deleted: boolean; crop_key: string }>(`/api/admin/mandi-prices/${encodeURIComponent(cropKey)}`, {
    method: "DELETE",
  });

export async function fetchKycPhotoBlobUrl(userId: string): Promise<string> {
  const token = getAdminToken();
  const res = await fetch(`${API_BASE}/api/admin/kyc-photo/${encodeURIComponent(userId)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to fetch protected Aadhaar KYC photo.");
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export const reviewKyc = (userId: string, action: "approve" | "reject", notes?: string) =>
  adminFetch(`/api/admin/users/${encodeURIComponent(userId)}/kyc`, {
    method: "PATCH",
    body: JSON.stringify({ action, notes }),
  });

export const toggleUserStatus = (userId: string, is_active: boolean) =>
  adminFetch(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ is_active }),
  });

export const updateListingStatus = (listingId: string, status: "active" | "paused" | "sold_out") =>
  adminFetch(`/api/admin/listings/${encodeURIComponent(listingId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });

export const deleteListing = (listingId: string) =>
  adminFetch(`/api/admin/listings/${encodeURIComponent(listingId)}`, { method: "DELETE" });

export const updateDealEscrow = (dealId: string, escrow_status: "held" | "released" | "disputed") =>
  adminFetch(`/api/admin/deals/${encodeURIComponent(dealId)}/escrow`, {
    method: "PATCH",
    body: JSON.stringify({ escrow_status }),
  });

export const updateLogisticsStatus = (
  logisticsId: string,
  delivery_status: "pickup_scheduled" | "picked_up" | "in_transit" | "delivered"
) =>
  adminFetch(`/api/admin/logistics/${encodeURIComponent(logisticsId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ delivery_status }),
  });

export const resolveDispute = (
  disputeId: string,
  action: "approve_refund" | "release_to_farmer" | "apply_deduction",
  resolution_notes: string,
  approved_deduction_amount = 0
) =>
  adminFetch(`/api/admin/disputes/${encodeURIComponent(disputeId)}/resolve`, {
    method: "POST",
    body: JSON.stringify({ action, resolution_notes, approved_deduction_amount }),
  });

export const triggerSettlementPayout = (settlementId: string, idempotency_key: string) =>
  adminFetch(`/api/admin/settlements/${encodeURIComponent(settlementId)}/payout`, {
    method: "POST",
    body: JSON.stringify({ idempotency_key }),
  });

export const upsertMandiPrice = (payload: {
  crop_key: string;
  display_name: string;
  category: string;
  mandi_price_per_kg: number;
  demand_trend: string;
}) =>
  adminFetch<AdminMandiPriceItem>("/api/admin/mandi-prices", {
    method: "POST",
    body: JSON.stringify(payload),
  });
