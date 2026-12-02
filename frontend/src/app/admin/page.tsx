"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Shield,
  Users,
  Sprout,
  Handshake,
  Truck,
  TrendingUp,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Ban,
  Eye,
  Trash2,
  PauseCircle,
  PlayCircle,
  Loader2,
  X,
  Layers,
  IndianRupee,
  FileText,
} from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  adminDeleteListing,
  adminResolveDispute,
  adminReviewKyc,
  adminToggleUserStatus,
  adminTriggerSettlementPayout,
  adminUpdateEscrow,
  adminUpdateListingStatus,
  adminUpdateLogisticsStatus,
  adminUpsertMandiPrice,
  fetchAdminAuditLogs,
  fetchAdminDeals,
  fetchAdminKycPhotoBlobUrl,
  fetchAdminListings,
  fetchAdminLots,
  fetchAdminMandiPrices,
  fetchAdminOverview,
  fetchAdminPools,
  fetchAdminUsers,
  getStoredToken,
  getStoredUser,
} from "@/lib/api";
import { formatCurrency } from "@/lib/units";
import type {
  AdminAuditLogItem,
  AdminDealItem,
  AdminMandiPriceItem,
  AdminOverview,
  AdminPoolItem,
  AdminUserItem,
  DeliveryStatusType,
  FarmerLotItem,
  ListingOut,
  UserMe,
} from "@/lib/types";

type AdminTab =
  | "overview"
  | "users"
  | "listings"
  | "deals"
  | "mandi"
  | "pools"
  | "settlements"
  | "audit";

export default function AdminDashboardPage() {
  const { t } = useT();
  const [me, setMe] = useState<UserMe | null>(null);
  const [tab, setTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [listings, setListings] = useState<ListingOut[]>([]);
  const [deals, setDeals] = useState<AdminDealItem[]>([]);
  const [mandiPrices, setMandiPrices] = useState<AdminMandiPriceItem[]>([]);
  const [pools, setPools] = useState<AdminPoolItem[]>([]);
  const [lots, setLots] = useState<FarmerLotItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);

  const [kycPreviewUrl, setKycPreviewUrl] = useState<string | null>(null);
  const [kycPreviewUser, setKycPreviewUser] = useState<AdminUserItem | null>(null);

  // Mandi edit form
  const [cropKey, setCropKey] = useState("");
  const [cropDisplay, setCropDisplay] = useState("");
  const [cropCategory, setCropCategory] = useState("vegetables");
  const [cropRate, setCropRate] = useState("");
  const [cropTrend, setCropTrend] = useState("high");

  const loadAll = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredUser();
    setMe(user);
    if (!token || user?.role !== "admin") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, us, ls, ds, mp, pl, lt, au] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminUsers(),
        fetchAdminListings(),
        fetchAdminDeals(),
        fetchAdminMandiPrices(),
        fetchAdminPools(),
        fetchAdminLots(),
        fetchAdminAuditLogs(),
      ]);
      setOverview(ov);
      setUsers(us);
      setListings(ls);
      setDeals(ds);
      setMandiPrices(mp);
      setPools(pl);
      setLots(lt);
      setAuditLogs(au);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleInspectKycPhoto = async (u: AdminUserItem) => {
    setBusyId(u.id);
    setError(null);
    try {
      const blobUrl = await fetchAdminKycPhotoBlobUrl(u.id);
      setKycPreviewUrl(blobUrl);
      setKycPreviewUser(u);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No Aadhaar photo available");
    } finally {
      setBusyId(null);
    }
  };

  const handleKycAction = async (userId: string, action: "approve" | "reject") => {
    setBusyId(userId);
    try {
      await adminReviewKyc(userId, action);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleUser = async (userId: string, nextActive: boolean) => {
    setBusyId(userId);
    try {
      await adminToggleUserStatus(userId, nextActive);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  const handleListingStatus = async (
    listingId: string,
    status: "active" | "paused" | "sold_out"
  ) => {
    setBusyId(listingId);
    try {
      await adminUpdateListingStatus(listingId, status);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteListing = async (listingId: string) => {
    setBusyId(listingId);
    try {
      await adminDeleteListing(listingId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  const handleEscrowChange = async (
    dealId: string,
    escrowStatus: "held" | "released" | "disputed"
  ) => {
    setBusyId(dealId);
    try {
      await adminUpdateEscrow(dealId, escrowStatus);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  const handleLogisticsChange = async (
    logisticsId: string,
    deliveryStatus: DeliveryStatusType
  ) => {
    setBusyId(logisticsId);
    try {
      await adminUpdateLogisticsStatus(logisticsId, deliveryStatus);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  const handleMandiSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cropKey.trim() || !cropRate) return;
    setBusyId("mandi");
    try {
      await adminUpsertMandiPrice({
        crop_key: cropKey.trim().toLowerCase(),
        display_name: (cropDisplay || cropKey).trim(),
        category: cropCategory,
        mandi_price_per_kg: Number(cropRate),
        demand_trend: cropTrend,
      });
      setCropKey("");
      setCropDisplay("");
      setCropRate("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setBusyId(null);
    }
  };

  if (!loading && me?.role !== "admin") {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-purple-200 bg-white p-8 text-center shadow-sm">
        <Shield className="mx-auto h-12 w-12 text-purple-700" />
        <h1 className="mt-3 text-xl font-extrabold text-gray-900">{t("adminPanelTitle")}</h1>
        <p className="mt-2 text-sm text-gray-600">
          Admin authentication required (`admin@kisansetu.demo`).
        </p>
        <Link
          href="/auth"
          className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-purple-700 px-6 text-sm font-bold text-white hover:bg-purple-800"
        >
          {t("login")} →
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Admin Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-gradient-to-r from-slate-900 via-purple-950 to-kisan-900 p-5 text-white shadow-lg">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
            <Shield className="h-6 w-6 text-amber-300" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold sm:text-2xl">{t("adminPanelTitle")}</h1>
            <p className="text-xs text-purple-200">
              Real-Time KYC Governance • Escrow & Logistics Control • Live Mandi Oracle
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white/15 px-4 text-xs font-bold hover:bg-white/25"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh Live Data</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Top KPI Cards */}
      {overview && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-gray-500">Total Users</p>
            <p className="mt-1 text-2xl font-black text-gray-900">{overview.total_users}</p>
            <p className="text-[11px] text-kisan-700">
              {overview.farmers_count} Farmers • {overview.buyers_count} Buyers
            </p>
          </div>
          <div className="rounded-2xl border border-kisan-200 bg-kisan-50 p-4 shadow-sm">
            <p className="text-xs font-semibold text-kisan-800">Aadhaar Verified</p>
            <p className="mt-1 text-2xl font-black text-kisan-900">
              {overview.verified_kyc_count}
            </p>
            <p className="text-[11px] text-amber-800">
              {overview.pending_kyc_count} Pending • {overview.suspended_users_count} Suspended
            </p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold text-gray-500">Active Listings</p>
            <p className="mt-1 text-2xl font-black text-gray-900">
              {overview.active_listings}/{overview.total_listings}
            </p>
            <p className="text-[11px] text-gray-600">{overview.total_volume_kg} kg listed</p>
          </div>
          <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
            <p className="text-xs font-semibold text-blue-800">Total Trade GMV</p>
            <p className="mt-1 text-xl font-black text-blue-950">
              {formatCurrency(overview.total_gmv)}
            </p>
            <p className="text-[11px] text-blue-800">
              {overview.completed_deals} Done • {overview.locked_deals} Active
            </p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
            <p className="text-xs font-semibold text-amber-900">Escrow Held</p>
            <p className="mt-1 text-xl font-black text-amber-950">
              {formatCurrency(overview.escrow_held_amount)}
            </p>
            <p className="text-[11px] text-kisan-800">
              Released: {formatCurrency(overview.escrow_released_amount)}
            </p>
          </div>
          <div className="rounded-2xl border border-kisan-300 bg-gradient-to-br from-kisan-600 to-kisan-700 p-4 text-white shadow-sm">
            <p className="text-xs font-semibold text-kisan-100">Extra Farmer Profit</p>
            <p className="mt-1 text-xl font-black">
              +{formatCurrency(overview.extra_farmer_income)}
            </p>
            <p className="text-[11px] text-kisan-100">Saved from middlemen</p>
          </div>
        </div>
      )}

      {/* Admin Navigation Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            { id: "overview", label: "Overview", icon: TrendingUp },
            { id: "users", label: `Users & KYC (${users.length})`, icon: Users },
            { id: "listings", label: `Listings (${listings.length})`, icon: Sprout },
            { id: "deals", label: `Deals & Logistics (${deals.length})`, icon: Handshake },
            { id: "pools", label: `Smart Pools (${pools.length})`, icon: Layers },
            { id: "settlements", label: `Lots & Settlements (${lots.length})`, icon: IndianRupee },
            { id: "audit", label: `Audit Logs (${auditLogs.length})`, icon: FileText },
            { id: "mandi", label: "Mandi Price Control", icon: Truck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              data-testid={`admin-tab-${item.id}`}
              className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold transition ${
                tab === item.id
                  ? "bg-slate-900 text-white shadow"
                  : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading && !overview ? (
        <div className="flex min-h-48 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-purple-700" />
        </div>
      ) : (
        <>
          {/* TAB 1: OVERVIEW */}
          {tab === "overview" && overview && (
            <div className="grid gap-4 md:grid-cols-2">
              <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-base font-extrabold text-gray-900">
                  Logistics Pipeline Status
                </h2>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  {Object.entries(overview.logistics_counts).map(([k, count]) => (
                    <div key={k} className="rounded-2xl bg-gray-50 p-3">
                      <p className="text-xs font-semibold uppercase text-gray-500">
                        {k.replace(/_/g, " ")}
                      </p>
                      <p className="mt-1 text-2xl font-black text-gray-900">{count}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs font-semibold text-gray-600">
                  Total Freight Booked: {formatCurrency(overview.logistics_total_cost)}
                </p>
              </section>

              <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-base font-extrabold text-gray-900">
                  Trust & Quality Health
                </h2>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-2xl bg-amber-50 p-3.5">
                    <span className="font-bold text-amber-900">Average Platform Rating</span>
                    <span className="text-xl font-black text-amber-950">
                      ⭐ {overview.avg_platform_rating} ({overview.total_ratings})
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-kisan-50 p-3.5">
                    <span className="font-bold text-kisan-900">Escrow Released to Farmers</span>
                    <span className="text-lg font-black text-kisan-900">
                      {formatCurrency(overview.escrow_released_amount)}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: USERS & KYC */}
          {tab === "users" && (
            <section className="space-y-3">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-extrabold text-gray-900">{u.name}</p>
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-gray-700">
                        {u.role}
                      </span>
                      {u.is_aadhaar_verified ? (
                        <span className="rounded-full bg-kisan-100 px-2.5 py-0.5 text-[11px] font-bold text-kisan-800">
                          KYC Verified ✅ ({u.masked_aadhaar})
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                          {u.kyc_status} ⚠️
                        </span>
                      )}
                      {!u.is_active && (
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                          SUSPENDED
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-gray-600">
                      {u.district}, {u.state} • {u.email || u.phone_masked || "—"} • Trust{" "}
                      <strong>{u.trust_score}/100</strong> • Sold {u.total_sold_kg} kg
                    </p>
                    {u.kyc_notes && (
                      <p className="mt-0.5 text-[11px] font-medium text-blue-700">
                        OCR/Review: {u.kyc_notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {u.has_kyc_photo && (
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleInspectKycPhoto(u)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-blue-300 bg-blue-50 px-3 text-xs font-bold text-blue-800 hover:bg-blue-100"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Inspect Card</span>
                      </button>
                    )}
                    {u.role !== "admin" && (
                      <>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleKycAction(u.id, "approve")}
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-kisan-600 px-3 text-xs font-bold text-white hover:bg-kisan-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve KYC</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleKycAction(u.id, "reject")}
                          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleToggleUser(u.id, !u.is_active)}
                          className={`inline-flex min-h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold ${
                            u.is_active
                              ? "border border-red-300 bg-red-50 text-red-700"
                              : "bg-slate-800 text-white"
                          }`}
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>{u.is_active ? "Suspend" : "Activate"}</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* TAB 3: LISTINGS MODERATION */}
          {tab === "listings" && (
            <section className="space-y-3">
              {listings.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-extrabold text-gray-900">{item.crop_name}</p>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold uppercase">
                        {item.listing_type} • {item.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-600">
                      By {item.seller.name} ({item.seller.district}) • {item.quantity_kg} kg @ ₹
                      {item.price_per_kg}/kg (Mandi ₹{item.mandi_ref_price_per_kg}/kg)
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        void handleListingStatus(
                          item.id,
                          item.status === "active" ? "paused" : "active"
                        )
                      }
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900"
                    >
                      {item.status === "active" ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5" />
                          <span>Activate</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleDeleteListing(item.id)}
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 text-xs font-bold text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* TAB 4: DEALS, ESCROW & LOGISTICS */}
          {tab === "deals" && (
            <section className="space-y-3">
              {deals.map((d) => (
                <div
                  key={d.id}
                  className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-extrabold text-gray-900">
                        {d.crop_name} • {d.agreed_qty_kg} kg @ ₹{d.agreed_price_per_kg}/kg ={" "}
                        {formatCurrency(d.total_amount)}
                      </p>
                      <p className="mt-1 text-xs text-gray-600">
                        Buyer: <strong>{d.buyer_name}</strong> → Seller:{" "}
                        <strong>{d.seller_name}</strong> • Deal:{" "}
                        <span className="font-bold uppercase">{d.deal_status}</span> • Escrow:{" "}
                        <span className="font-bold uppercase text-kisan-800">{d.escrow_status}</span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {d.escrow_status !== "released" && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => void handleEscrowChange(d.id, "released")}
                          className="min-h-9 rounded-xl bg-kisan-600 px-3 text-xs font-bold text-white"
                        >
                          Release Escrow
                        </button>
                      )}
                      {d.escrow_status !== "disputed" && (
                        <button
                          type="button"
                          disabled={busyId === d.id}
                          onClick={() => void handleEscrowChange(d.id, "disputed")}
                          className="min-h-9 rounded-xl border border-red-300 bg-red-50 px-3 text-xs font-bold text-red-700"
                        >
                          Flag Dispute
                        </button>
                      )}
                    </div>
                  </div>

                  {d.logistics && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 p-3 text-xs">
                      <span>
                        🚚 {d.logistics.vehicle_type.toUpperCase()} ({d.logistics.distance_km} km • ₹
                        {d.logistics.transport_cost}) • Status:{" "}
                        <strong className="uppercase">{d.logistics.delivery_status}</strong>
                      </span>
                      <select
                        value={d.logistics.delivery_status}
                        onChange={(e) =>
                          void handleLogisticsChange(
                            d.logistics!.id,
                            e.target.value as DeliveryStatusType
                          )
                        }
                        className="min-h-9 rounded-lg border border-gray-300 bg-white px-2 text-xs font-bold"
                      >
                        <option value="pickup_scheduled">pickup_scheduled</option>
                        <option value="picked_up">picked_up</option>
                        <option value="in_transit">in_transit</option>
                        <option value="delivered">delivered</option>
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {/* TAB 5: MANDI PRICE ORACLE */}
          {tab === "mandi" && (
            <div className="space-y-4">
              <form
                onSubmit={handleMandiSave}
                className="grid gap-3 rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm sm:grid-cols-5"
              >
                <input
                  type="text"
                  required
                  value={cropKey}
                  onChange={(e) => setCropKey(e.target.value)}
                  placeholder="Crop key (e.g. tomato)"
                  className="min-h-11 rounded-xl border border-gray-300 px-3 text-sm"
                />
                <input
                  type="text"
                  value={cropDisplay}
                  onChange={(e) => setCropDisplay(e.target.value)}
                  placeholder="Display Name (Tomato)"
                  className="min-h-11 rounded-xl border border-gray-300 px-3 text-sm"
                />
                <select
                  value={cropCategory}
                  onChange={(e) => setCropCategory(e.target.value)}
                  className="min-h-11 rounded-xl border border-gray-300 bg-white px-3 text-sm"
                >
                  <option value="vegetables">Vegetables</option>
                  <option value="grains">Grains</option>
                  <option value="fruits">Fruits</option>
                  <option value="spices">Spices</option>
                  <option value="pulses">Pulses</option>
                </select>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  value={cropRate}
                  onChange={(e) => setCropRate(e.target.value)}
                  placeholder="Mandi ₹/kg"
                  className="min-h-11 rounded-xl border border-gray-300 px-3 text-sm"
                />
                <div className="flex gap-2">
                  <select
                    value={cropTrend}
                    onChange={(e) => setCropTrend(e.target.value)}
                    className="min-h-11 flex-1 rounded-xl border border-gray-300 bg-white px-2 text-xs font-bold"
                  >
                    <option value="high">high</option>
                    <option value="moderate">moderate</option>
                    <option value="stable">stable</option>
                  </select>
                  <button
                    type="submit"
                    disabled={busyId === "mandi"}
                    className="min-h-11 rounded-xl bg-kisan-600 px-4 text-xs font-bold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {mandiPrices.map((mp) => (
                  <div
                    key={mp.crop_key}
                    className="flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-3.5 text-sm shadow-sm"
                  >
                    <div>
                      <p className="font-extrabold text-gray-900">{mp.display_name}</p>
                      <p className="text-xs text-gray-500">
                        {mp.category} • {mp.demand_trend} •{" "}
                        <span className="font-semibold text-kisan-700">{mp.source}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCropKey(mp.crop_key);
                        setCropDisplay(mp.display_name);
                        setCropCategory(mp.category);
                        setCropRate(String(mp.mandi_price_per_kg));
                        setCropTrend(mp.demand_trend);
                      }}
                      className="rounded-xl bg-kisan-50 px-3 py-1.5 text-sm font-black text-kisan-800 hover:bg-kisan-100"
                    >
                      ₹{mp.mandi_price_per_kg}/kg
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: ADMIN SMART POOLS */}
          {tab === "pools" && (
            <div className="space-y-3 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-gray-900">
                  Smart Supply Pooled Orders ({pools.length})
                </h2>
                <Link
                  href="/pool/new"
                  className="rounded-xl bg-kisan-700 px-3 py-1.5 text-xs font-extrabold text-white"
                >
                  Open Pooling Tool
                </Link>
              </div>
              {pools.length === 0 ? (
                <p className="text-xs text-gray-500">No pooled orders created yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {pools.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-extrabold text-gray-900">
                          {p.crop_name} — {p.secured_qty_kg}/{p.required_qty_kg} kg • Buyer:{" "}
                          {p.buyer_name}
                        </p>
                        <p className="text-gray-500">
                          Avg ₹{p.weighted_avg_price_per_kg}/kg • Landed ₹
                          {p.total_estimated_landed_cost} • Lots: {p.lots_count} • Payment:{" "}
                          <strong className="uppercase">{p.payment_status}</strong>
                          {p.payment_ref ? ` (${p.payment_ref})` : ""}
                          {p.is_simulated ? " [SANDBOX]" : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-kisan-100 px-2.5 py-1 text-[11px] font-extrabold uppercase text-kisan-800">
                          {p.status.replace(/_/g, " ")}
                        </span>
                        <Link
                          href={`/pool/${p.id}`}
                          className="rounded-xl border border-gray-300 px-3 py-1 font-bold hover:bg-gray-50"
                        >
                          Inspect
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 7: LOT SETTLEMENTS & DISPUTES */}
          {tab === "settlements" && (
            <div className="space-y-3 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-extrabold text-gray-900">
                Farmer Lots, Disputes & Idempotent Settlement Payouts ({lots.length})
              </h2>
              {lots.length === 0 ? (
                <p className="text-xs text-gray-500">No farmer lots created yet.</p>
              ) : (
                <div className="space-y-3">
                  {lots.map((lot) => (
                    <div
                      key={lot.id}
                      className="rounded-2xl border border-gray-200 bg-gray-50/50 p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-extrabold text-gray-900">
                            {lot.crop_name} • Farmer: {lot.farmer_name} → Buyer: {lot.buyer_name}
                          </p>
                          <p className="text-gray-600">
                            Lot {lot.id} • Agreed: {lot.agreed_qty_kg} kg @ ₹
                            {lot.agreed_price_per_kg}/kg • Delivery:{" "}
                            <strong className="uppercase">{lot.delivery_status}</strong> • Quality:{" "}
                            <strong className="uppercase">{lot.quality_status}</strong>
                          </p>
                          {lot.settlement && (
                            <p className="mt-1 font-semibold text-emerald-800">
                              Gross ₹{lot.settlement.gross_accepted_amount} → Net Payable ₹
                              {lot.settlement.net_payable_amount} • Settlement:{" "}
                              <strong className="uppercase">{lot.settlement.status}</strong>
                              {lot.settlement.payout_reference
                                ? ` • Ref: ${lot.settlement.payout_reference} ${
                                    lot.settlement.is_simulated ? "(SANDBOX)" : ""
                                  }`
                                : ""}
                            </p>
                          )}
                          {lot.dispute && (
                            <p className="mt-1 font-semibold text-amber-800">
                              Dispute [{lot.dispute.status}]: {lot.dispute.reason}
                              {lot.dispute.final_resolution
                                ? ` — ${lot.dispute.final_resolution}`
                                : ""}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {lot.settlement && lot.settlement.status === "eligible" && (
                            <button
                              type="button"
                              disabled={busyId === lot.settlement.id}
                              onClick={async () => {
                                setBusyId(lot.settlement!.id);
                                try {
                                  await adminTriggerSettlementPayout(
                                    lot.settlement!.id,
                                    `adm_pay_${lot.settlement!.id}`
                                  );
                                  await loadAll();
                                } catch (err) {
                                  setError(
                                    err instanceof Error ? err.message : "Payout failed"
                                  );
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="rounded-xl bg-emerald-700 px-3 py-1.5 font-extrabold text-white hover:bg-emerald-800"
                            >
                              Execute Idempotent Payout (Sandbox)
                            </button>
                          )}

                          {lot.dispute && lot.dispute.status !== "resolved" && (
                            <>
                              <button
                                type="button"
                                disabled={busyId === lot.dispute.id}
                                onClick={async () => {
                                  setBusyId(lot.dispute!.id);
                                  try {
                                    await adminResolveDispute(lot.dispute!.id, {
                                      action: "release_to_farmer",
                                      resolution_notes:
                                        "Admin verified evidence and released eligible lot payment to farmer.",
                                    });
                                    await loadAll();
                                  } catch (err) {
                                    setError(
                                      err instanceof Error ? err.message : "Resolve failed"
                                    );
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="rounded-xl bg-kisan-700 px-3 py-1.5 font-extrabold text-white"
                              >
                                Release to Farmer
                              </button>
                              <button
                                type="button"
                                disabled={busyId === lot.dispute.id}
                                onClick={async () => {
                                  setBusyId(lot.dispute!.id);
                                  try {
                                    await adminResolveDispute(lot.dispute!.id, {
                                      action: "approve_refund",
                                      resolution_notes:
                                        "Admin approved refund for rejected lot quantity.",
                                    });
                                    await loadAll();
                                  } catch (err) {
                                    setError(
                                      err instanceof Error ? err.message : "Refund failed"
                                    );
                                  } finally {
                                    setBusyId(null);
                                  }
                                }}
                                className="rounded-xl bg-red-600 px-3 py-1.5 font-extrabold text-white"
                              >
                                Approve Refund
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 8: IMMUTABLE AUDIT LOGS */}
          {tab === "audit" && (
            <div className="space-y-3 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-base font-extrabold text-gray-900">
                Immutable Settlement & Payment Audit Logs ({auditLogs.length})
              </h2>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-gray-500">No audit events recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-gray-100 bg-gray-50 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-extrabold uppercase text-kisan-900">
                          {log.action} ({log.entity_type} #{log.entity_id})
                        </span>
                        <span className="text-[11px] text-gray-500">
                          Actor: {log.actor_role} ({log.actor_id})
                        </span>
                      </div>
                      {log.details_json && (
                        <p className="mt-1 font-mono text-[11px] text-gray-600">
                          {log.details_json}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Admin Protected Aadhaar Photo Modal */}
      {kycPreviewUrl && kycPreviewUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <div>
                <h3 className="text-base font-extrabold text-gray-900">
                  Private KYC Inspection — {kycPreviewUser.name}
                </h3>
                <p className="text-xs text-gray-500">{kycPreviewUser.masked_aadhaar}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(kycPreviewUrl);
                  setKycPreviewUrl(null);
                  setKycPreviewUser(null);
                }}
              >
                <X className="h-5 w-5 text-gray-500" />
              </button>
            </div>
            <img
              src={kycPreviewUrl}
              alt="Private Aadhaar Card"
              className="max-h-80 w-full rounded-2xl border object-contain bg-gray-50"
            />
          </div>
        </div>
      )}
    </div>
  );
}
