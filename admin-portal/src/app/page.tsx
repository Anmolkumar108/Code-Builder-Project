"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Globe,
  Handshake,
  IndianRupee,
  Laptop,
  Layers,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sprout,
  Trash2,
  TrendingUp,
  Truck,
  UserPlus,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  adminLogoutServer,
  cancelAdminPool,
  deleteListing,
  deleteMandiOverride,
  fetchAdminChats,
  fetchAuditLogs,
  fetchDeals,
  fetchKycPhotoBlobUrl,
  fetchListings,
  fetchLots,
  fetchMandi,
  fetchOverview,
  fetchPools,
  fetchSecurityStatus,
  fetchUsers,
  getAdminExpiryMs,
  getAdminToken,
  getAdminUser,
  resolveDispute,
  resolveMediaUrl,
  reviewKyc,
  toggleUserStatus,
  triggerSettlementPayout,
  updateDealEscrow,
  updateListingStatus,
  updateLogisticsStatus,
  upsertMandiPrice,
  USER_APP_URL,
} from "@/lib/adminApi";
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
} from "@/lib/types";

type TabId =
  | "overview"
  | "signups"
  | "users"
  | "listings"
  | "deals"
  | "pools"
  | "settlements"
  | "chats"
  | "mandi"
  | "security";

interface ConfirmModalState {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  withInputLabel?: string;
  defaultInput?: string;
  withNumberLabel?: string;
  onConfirm: (noteText: string, numVal: number) => Promise<void>;
}

export default function ExternalAdminDashboard() {
  const router = useRouter();
  const [adminUser, setAdminUser] = useState<AdminUserProfile | null>(null);
  const [tab, setTab] = useState<TabId>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");
  const [minsLeft, setMinsLeft] = useState<number>(45);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [secStatus, setSecStatus] = useState<AdminSecurityStatus | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [listings, setListings] = useState<AdminListingItem[]>([]);
  const [deals, setDeals] = useState<AdminDealItem[]>([]);
  const [pools, setPools] = useState<AdminPoolItem[]>([]);
  const [lots, setLots] = useState<FarmerLotItem[]>([]);
  const [chats, setChats] = useState<AdminChatOverviewItem[]>([]);
  const [mandiPrices, setMandiPrices] = useState<AdminMandiPriceItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);

  const [globalSearch, setGlobalSearch] = useState("");
  const [userFilter, setUserFilter] = useState<"all" | "new" | "pending_kyc" | "suspended">("all");
  const [listingFilter, setListingFilter] = useState<"all" | "active" | "paused">("all");

  const [kycPreviewUrl, setKycPreviewUrl] = useState<string | null>(null);
  const [kycPreviewUser, setKycPreviewUser] = useState<AdminUserItem | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmModalState | null>(null);
  const [modalNote, setModalNote] = useState("");
  const [modalNumber, setModalNumber] = useState("0");

  const [cropKey, setCropKey] = useState("");
  const [cropDisplay, setCropDisplay] = useState("");
  const [cropCategory, setCropCategory] = useState("vegetables");
  const [cropRate, setCropRate] = useState("");
  const [cropTrend, setCropTrend] = useState("high");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    const token = getAdminToken();
    const user = getAdminUser();
    if (!token || !user || user.role !== "admin") {
      router.replace("/login");
      return;
    }
    setAdminUser(user);
    setLoading(true);
    setError(null);
    try {
      const [ov, sc, us, ls, ds, pl, lt, ch, mp, au] = await Promise.all([
        fetchOverview(),
        fetchSecurityStatus(),
        fetchUsers(),
        fetchListings(),
        fetchDeals(),
        fetchPools(),
        fetchLots(),
        fetchAdminChats(),
        fetchMandi(),
        fetchAuditLogs(),
      ]);
      setOverview(ov);
      setSecStatus(sc);
      setUsers(us);
      setListings(ls);
      setDeals(ds);
      setPools(pl);
      setLots(lt);
      setChats(ch);
      setMandiPrices(mp);
      setAuditLogs(au);
      setLastSyncedAt(new Date().toLocaleTimeString());
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load admin telemetry.";
      setError(msg);
      if (msg.toLowerCase().includes("expired") || msg.toLowerCase().includes("revoked")) {
        router.replace("/login");
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    let lastActivity = Date.now();
    const bump = () => {
      lastActivity = Date.now();
    };
    window.addEventListener("mousemove", bump);
    window.addEventListener("keydown", bump);
    window.addEventListener("click", bump);

    const timer = setInterval(() => {
      const exp = getAdminExpiryMs();
      if (exp) {
        const rem = Math.max(0, Math.ceil((exp - Date.now()) / 60000));
        setMinsLeft(rem);
        if (rem <= 0) {
          void adminLogoutServer().then(() => router.replace("/login"));
          return;
        }
      }
      if (Date.now() - lastActivity > 15 * 60 * 1000) {
        void adminLogoutServer().then(() => router.replace("/login"));
      }
    }, 15000);

    return () => {
      window.removeEventListener("mousemove", bump);
      window.removeEventListener("keydown", bump);
      window.removeEventListener("click", bump);
      clearInterval(timer);
    };
  }, [router]);

  const handleLogout = async () => {
    await adminLogoutServer();
    router.replace("/login");
  };

  const openConfirmModal = (cfg: ConfirmModalState) => {
    setModalNote(cfg.defaultInput || "");
    setModalNumber("0");
    setConfirmState(cfg);
  };

  const handleInspectKyc = async (u: AdminUserItem) => {
    setBusyId(u.id);
    setError(null);
    try {
      const url = await fetchKycPhotoBlobUrl(u.id);
      setKycPreviewUrl(url);
      setKycPreviewUser(u);
      const refreshedLogs = await fetchAuditLogs();
      setAuditLogs(refreshedLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No KYC photo available.");
    } finally {
      setBusyId(null);
    }
  };

  const exportAuditCsv = () => {
    const header = "id,action,entity_type,entity_id,actor_role,actor_id,created_at,details_json\n";
    const rows = auditLogs
      .map((l) =>
        [
          l.id,
          l.action,
          l.entity_type,
          l.entity_id,
          l.actor_role,
          l.actor_id || "",
          l.created_at,
          `"${(l.details_json || "").replace(/"/g, '""')}"`,
        ].join(",")
      )
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kisansetu_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const q = globalSearch.trim().toLowerCase();

  const filteredUsers = users.filter((u) => {
    if (userFilter === "new" && !u.is_new_today) return false;
    if (userFilter === "pending_kyc" && !["pending", "not_submitted"].includes(u.kyc_status)) {
      return false;
    }
    if (userFilter === "suspended" && u.is_active) return false;
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      (u.email || "").toLowerCase().includes(q) ||
      u.district.toLowerCase().includes(q) ||
      (u.registration_ip || "").toLowerCase().includes(q) ||
      (u.device_model || "").toLowerCase().includes(q)
    );
  });

  const filteredListings = listings.filter((l) => {
    if (listingFilter !== "all" && l.status !== listingFilter) return false;
    if (!q) return true;
    return (
      l.crop_name.toLowerCase().includes(q) ||
      l.seller.name.toLowerCase().includes(q) ||
      l.seller.district.toLowerCase().includes(q)
    );
  });

  const filteredLogs = auditLogs.filter((l) => {
    if (!q) return true;
    return (
      l.action.toLowerCase().includes(q) ||
      l.entity_type.toLowerCase().includes(q) ||
      l.entity_id.toLowerCase().includes(q) ||
      (l.details_json || "").toLowerCase().includes(q)
    );
  });

  const nonAdminUsers = users.filter((u) => u.role !== "admin");
  const kycPct = nonAdminUsers.length
    ? Math.round((nonAdminUsers.filter((u) => u.is_aadhaar_verified).length / nonAdminUsers.length) * 100)
    : 0;
  const farmersPct = nonAdminUsers.length
    ? Math.round((overview?.farmers_count || 0) / nonAdminUsers.length * 100)
    : 0;

  const navGroups: {
    title: string;
    items: {
      id: TabId;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
    }[];
  }[] = [
    {
      title: "Core Operations",
      items: [
        { id: "overview" as const, label: "Executive Overview", icon: TrendingUp },
        {
          id: "signups" as const,
          label: "New Signups & Devices",
          icon: UserPlus,
          badge: overview?.new_users_24h || undefined,
        },
        { id: "users" as const, label: "Users & Aadhaar KYC", icon: Users, badge: users.length },
      ],
    },
    {
      title: "Marketplace & Trade",
      items: [
        { id: "listings" as const, label: "Listings Control", icon: Sprout, badge: listings.length },
        { id: "deals" as const, label: "Deals & Logistics", icon: Handshake, badge: deals.length },
        { id: "pools" as const, label: "Smart Supply Pools", icon: Layers, badge: pools.length },
        {
          id: "settlements" as const,
          label: "Lots, Disputes & Payouts",
          icon: IndianRupee,
          badge: overview?.open_disputes_count || undefined,
        },
        { id: "chats" as const, label: "Trade Chat Monitor", icon: MessageSquare, badge: chats.length },
      ],
    },
    {
      title: "Governance & Oracle",
      items: [
        { id: "mandi" as const, label: "Live Mandi Oracle", icon: Truck },
        { id: "security" as const, label: "Security & Audit Trail", icon: ShieldAlert },
      ],
    },
  ];

  return (
    <div className="flex min-h-screen bg-slate-100 text-slate-900">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Enterprise Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-slate-800 bg-slate-950 text-slate-200 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-lg shadow-emerald-900/40">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <p className="text-sm font-black tracking-tight text-white">KisanSetu Admin</p>
              <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                Enterprise Command
              </p>
            </div>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                {group.title}
              </p>
              <div className="mt-1.5 space-y-1">
                {group.items.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setSidebarOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-xs font-bold transition ${
                        active
                          ? "bg-emerald-600 text-white shadow-md shadow-emerald-950/50"
                          : "text-slate-300 hover:bg-slate-900 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <item.icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            active ? "bg-white/20 text-white" : "bg-slate-800 text-emerald-400"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-800 p-4 text-xs">
          <div className="rounded-xl bg-slate-900 p-3">
            <p className="text-[11px] font-bold text-emerald-400">Isolated 2FA Session</p>
            <p className="mt-0.5 truncate font-semibold text-white">{adminUser?.email}</p>
            <p className="mt-0.5 text-[10px] text-slate-400">
              JWT TTL: {minsLeft}m • Idle lock: 15m
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            data-testid="admin-logout-btn"
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-950/50 py-2 text-xs font-extrabold text-red-200 hover:bg-red-900/70"
          >
            <LogOut className="h-3.5 w-3.5" /> Revoke Session & Exit
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Glass Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-xl border border-slate-200 p-2 text-slate-700 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="relative w-60 sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Filter users, IP, device model, crops, audit..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-medium text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                Live DB Sync {lastSyncedAt ? `(${lastSyncedAt})` : ""}
              </span>
              <a
                href={USER_APP_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Public App
              </a>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Sync Now
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 space-y-6 p-4 sm:p-6">
          {toast && (
            <div className="flex items-center justify-between rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-extrabold text-emerald-900 shadow-xs">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {toast}
              </span>
              <button type="button" onClick={() => setToast(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-bold text-red-800">
              {error}
            </div>
          )}

          {loading && !overview ? (
            <div className="flex min-h-64 items-center justify-center rounded-3xl bg-white p-12 shadow-xs">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
            </div>
          ) : (
            <>
              {/* TAB: OVERVIEW */}
              {tab === "overview" && overview && (
                <div className="space-y-6">
                  {/* Top Real KPI Grid */}
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
                    {[
                      {
                        label: "Total Accounts",
                        val: String(overview.total_users),
                        sub: `${overview.new_users_24h} joined last 24h`,
                        tone: "border-slate-200 bg-white",
                      },
                      {
                        label: "Aadhaar KYC Verified",
                        val: `${overview.verified_kyc_count}/${nonAdminUsers.length}`,
                        sub: `${overview.pending_kyc_count} pending • ${overview.suspended_users_count} suspended`,
                        tone: "border-emerald-200 bg-emerald-50/70",
                      },
                      {
                        label: "Live Marketplace",
                        val: `${overview.active_listings}/${overview.total_listings}`,
                        sub: `${overview.total_volume_kg} kg listed`,
                        tone: "border-slate-200 bg-white",
                      },
                      {
                        label: "Real Trade GMV",
                        val: `₹${overview.total_gmv.toLocaleString("en-IN")}`,
                        sub: `${overview.completed_deals} done • ${overview.locked_deals} active`,
                        tone: "border-blue-200 bg-blue-50/70",
                      },
                      {
                        label: "Farmer Extra Income",
                        val: `+₹${overview.extra_farmer_income.toLocaleString("en-IN")}`,
                        sub: "Real gain vs middleman est.",
                        tone: "border-amber-200 bg-amber-50/70",
                      },
                      {
                        label: "Pools & Payouts",
                        val: `${overview.total_pools} Pools`,
                        sub: `₹${overview.eligible_payouts_amount} eligible • ₹${overview.paid_payouts_amount} paid`,
                        tone: "border-indigo-200 bg-indigo-50/70",
                      },
                    ].map((card) => (
                      <div key={card.label} className={`rounded-2xl border p-4 shadow-xs ${card.tone}`}>
                        <p className="text-[11px] font-bold text-slate-500">{card.label}</p>
                        <p className="mt-1.5 text-2xl font-black text-slate-900">{card.val}</p>
                        <p className="mt-1 text-[11px] font-medium text-slate-600">{card.sub}</p>
                      </div>
                    ))}
                  </div>

                  {/* Real Telemetry Visualizations + Live Registration Feed */}
                  <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                    <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-5">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-black text-slate-900">
                          Real Platform Composition (Live DB)
                        </h2>
                        <Activity className="h-4 w-4 text-emerald-600" />
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-bold">
                          <span>Aadhaar Verification Coverage</span>
                          <span className="text-emerald-700">{kycPct}%</span>
                        </div>
                        <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-emerald-600" style={{ width: `${kycPct}%` }} />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs font-bold">
                          <span>Farmer vs Buyer Split</span>
                          <span className="text-blue-700">
                            {farmersPct}% Farmers / {100 - farmersPct}% Buyers
                          </span>
                        </div>
                        <div className="mt-1.5 flex h-2.5 overflow-hidden rounded-full bg-blue-200">
                          <div className="h-full bg-emerald-600" style={{ width: `${farmersPct}%` }} />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                        <div className="rounded-2xl bg-slate-50 p-3">
                          <span className="text-slate-500">Protected Payment (Sandbox) Held / Released</span>
                          <p className="mt-1 font-extrabold text-slate-900">
                            ₹{overview.escrow_held_amount} / ₹{overview.escrow_released_amount}
                          </p>
                        </div>
                        <div className="rounded-2xl bg-slate-50 p-3">
                          <span className="text-slate-500">Open Lot Disputes</span>
                          <p className="mt-1 font-extrabold text-amber-700">
                            {overview.open_disputes_count} open
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Recent Registrations & Real Device Intelligence */}
                    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-7">
                      <div className="flex items-center justify-between">
                        <div>
                          <h2 className="text-sm font-black text-slate-900">
                            Live Registration & Device Telemetry
                          </h2>
                          <p className="text-[11px] text-slate-500">
                            Automatically captures IP address, device model, OS & browser when users register or sign in.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTab("signups")}
                          className="text-xs font-extrabold text-emerald-700 hover:underline"
                        >
                          View All →
                        </button>
                      </div>

                      <div className="mt-4 space-y-2.5">
                        {users.slice(0, 5).map((u) => (
                          <div
                            key={u.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                          >
                            <div>
                              <p className="flex items-center gap-1.5 font-extrabold text-slate-900">
                                {u.name}
                                <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                                  {u.role}
                                </span>
                                {u.is_new_today && (
                                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[9px] font-black text-white">
                                    NEW
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {u.district}, {u.state} • Joined {new Date(u.created_at).toLocaleDateString()}
                              </p>
                            </div>
                            <div className="text-right text-[11px]">
                              <p className="font-mono font-bold text-slate-800">
                                IP: {u.registration_ip || u.last_login_ip || "Seeded / Pre-Telemetry"}
                              </p>
                              <p className="text-slate-600">
                                {u.device_model
                                  ? `${u.device_model} (${u.device_os || ""} • ${u.device_browser || ""})`
                                  : "Awaiting live login"}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB: NEW SIGNUPS & DEVICE TELEMETRY */}
              {tab === "signups" && (
                <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-black text-slate-900">
                        User Registration IP & Device Intelligence
                      </h2>
                      <p className="text-xs text-slate-500">
                        Every new registration records real request IP, mobile model / PC platform, OS, browser, and timestamp.
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-800">
                      {overview?.new_users_24h ?? 0} Joined in Last 24h
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2.5 pr-4">User & Location</th>
                          <th className="py-2.5 pr-4">Registration IP</th>
                          <th className="py-2.5 pr-4">Last Login IP</th>
                          <th className="py-2.5 pr-4">Device Model & Type</th>
                          <th className="py-2.5 pr-4">OS / Browser</th>
                          <th className="py-2.5">Registered At</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-3 pr-4">
                              <p className="flex items-center gap-1.5 font-extrabold text-slate-900">
                                {u.name}
                                {u.is_new_today && (
                                  <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                                    NEW
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {u.role.toUpperCase()} • {u.district}, {u.state}
                              </p>
                            </td>
                            <td className="py-3 pr-4 font-mono text-[11px] font-bold text-slate-800">
                              <Globe className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
                              {u.registration_ip || "Not recorded"}
                            </td>
                            <td className="py-3 pr-4 font-mono text-[11px] text-slate-600">
                              {u.last_login_ip || "—"}
                            </td>
                            <td className="py-3 pr-4 font-semibold text-slate-800">
                              {u.device_type === "Mobile" || u.device_type === "Tablet" ? (
                                <Smartphone className="mr-1 inline h-3.5 w-3.5 text-indigo-600" />
                              ) : (
                                <Laptop className="mr-1 inline h-3.5 w-3.5 text-slate-600" />
                              )}
                              {u.device_model || "—"} {u.device_type ? `(${u.device_type})` : ""}
                            </td>
                            <td className="py-3 pr-4 text-slate-600">
                              {u.device_os || "—"} • {u.device_browser || "—"}
                            </td>
                            <td className="py-3 text-[11px] text-slate-500">
                              {new Date(u.created_at).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* TAB: USERS & AADHAAR KYC */}
              {tab === "users" && (
                <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-black text-slate-900">
                      Users, Aadhaar KYC & Trust Moderation
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "all", label: "All Users" },
                          { id: "new", label: "New (<24h)" },
                          { id: "pending_kyc", label: "Pending KYC" },
                          { id: "suspended", label: "Suspended" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setUserFilter(f.id)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold ${
                            userFilter === f.id
                              ? "bg-slate-900 text-white"
                              : "border border-slate-200 bg-slate-50 text-slate-700"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {filteredUsers.map((u) => (
                      <div
                        key={u.id}
                        className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-slate-900">{u.name}</span>
                            <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-black uppercase text-slate-800">
                              {u.role}
                            </span>
                            {u.is_new_today && (
                              <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-black text-white">
                                NEW SIGNUP
                              </span>
                            )}
                            {!u.is_active && (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-black text-red-700">
                                SUSPENDED
                              </span>
                            )}
                          </div>
                          <p className="text-slate-600">
                            {u.email || "No Email"} • Phone: {u.phone_masked || "—"} • {u.district}, {u.state}
                          </p>
                          <p className="text-slate-600">
                            Aadhaar: <strong>{u.masked_aadhaar || "None"}</strong> • KYC:{" "}
                            <strong className="uppercase">{u.kyc_status}</strong> • Trust Score:{" "}
                            <strong>{u.trust_score}</strong>
                          </p>
                          {(u.registration_ip || u.device_model) && (
                            <p className="font-mono text-[11px] text-slate-500">
                              Reg IP: {u.registration_ip || "—"} • Device: {u.device_model || "—"} (
                              {u.device_os || "—"})
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {u.has_kyc_photo && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={() => void handleInspectKyc(u)}
                              className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-bold text-slate-800 hover:bg-slate-100"
                            >
                              <Eye className="h-3.5 w-3.5" /> Inspect Aadhaar Photo
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              openConfirmModal({
                                title: `Approve KYC for ${u.name}?`,
                                description: "Marks Aadhaar KYC verified and recalculates seller trust score.",
                                confirmLabel: "Approve KYC",
                                withInputLabel: "Approval Notes",
                                defaultInput: "Verified via External Admin Portal",
                                onConfirm: async (notes) => {
                                  await reviewKyc(u.id, "approve", notes);
                                  await loadAll();
                                  showToast(`KYC approved for ${u.name}`);
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1.5 font-bold text-white hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve KYC
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openConfirmModal({
                                title: `Reject KYC for ${u.name}?`,
                                description: "Marks KYC rejected; specify exact reason for audit log.",
                                confirmLabel: "Reject KYC",
                                danger: true,
                                withInputLabel: "Rejection Reason (Mandatory)",
                                defaultInput: "Blurry Aadhaar photo / mismatch",
                                onConfirm: async (notes) => {
                                  await reviewKyc(u.id, "reject", notes || "Rejected by Admin");
                                  await loadAll();
                                  showToast(`KYC rejected for ${u.name}`);
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 font-bold text-white hover:bg-amber-700"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject KYC
                          </button>
                          {u.role !== "admin" && (
                            <button
                              type="button"
                              onClick={() =>
                                openConfirmModal({
                                  title: u.is_active ? `Suspend ${u.name}?` : `Reactivate ${u.name}?`,
                                  description: u.is_active
                                    ? "Immediately revokes marketplace login & trading permissions."
                                    : "Restores full platform access.",
                                  confirmLabel: u.is_active ? "Suspend Account" : "Reactivate Account",
                                  danger: u.is_active,
                                  onConfirm: async () => {
                                    await toggleUserStatus(u.id, !u.is_active);
                                    await loadAll();
                                    showToast(`${u.name} ${u.is_active ? "suspended" : "reactivated"}`);
                                  },
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold ${
                                u.is_active
                                  ? "bg-red-600 text-white hover:bg-red-700"
                                  : "bg-slate-900 text-white"
                              }`}
                            >
                              <Ban className="h-3.5 w-3.5" /> {u.is_active ? "Suspend" : "Activate"}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB: LISTINGS */}
              {tab === "listings" && (
                <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-black text-slate-900">
                      Marketplace Stock Control ({filteredListings.length})
                    </h2>
                    <div className="flex gap-1.5">
                      {(["all", "active", "paused"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setListingFilter(st)}
                          className={`rounded-xl px-3 py-1.5 text-xs font-bold uppercase ${
                            listingFilter === st
                              ? "bg-slate-900 text-white"
                              : "border border-slate-200 bg-slate-50 text-slate-700"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {filteredListings.map((l) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {l.photos[0] && (
                            <img
                              src={resolveMediaUrl(l.photos[0])}
                              alt={l.crop_name}
                              className="h-16 w-20 shrink-0 rounded-xl border object-cover"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="truncate font-extrabold text-slate-900">
                              {l.crop_name} ({l.listing_type.toUpperCase()})
                            </p>
                            <p className="text-slate-600">
                              ₹{l.price_per_kg}/kg • {l.quantity_kg} kg • {l.seller.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {l.availability_status === "upcoming"
                                ? `Pickup from ${l.available_from}`
                                : "Available Now"}{" "}
                              • Status: <strong className="uppercase">{l.status}</strong>
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await updateListingStatus(l.id, l.status === "active" ? "paused" : "active");
                                await loadAll();
                                showToast(`Listing ${l.crop_name} updated.`);
                              } catch (err) {
                                setError(err instanceof Error ? err.message : "Failed to update listing status");
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-2.5 py-1 font-bold hover:bg-slate-50"
                          >
                            {l.status === "active" ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5" /> Pause
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5" /> Activate
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openConfirmModal({
                                title: `Delete listing "${l.crop_name}"?`,
                                description: "Permanently deletes this listing from KisanSetu marketplace.",
                                confirmLabel: "Delete Listing",
                                danger: true,
                                onConfirm: async () => {
                                  await deleteListing(l.id);
                                  await loadAll();
                                  showToast(`Listing "${l.crop_name}" deleted.`);
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-red-600 px-2.5 py-1 font-bold text-white hover:bg-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB: DIRECT DEALS & LOGISTICS */}
              {tab === "deals" && (
                <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-black text-slate-900">Direct Deals & Logistics</h2>
                  {deals.length === 0 ? (
                    <p className="text-xs text-slate-500">No direct deals recorded yet.</p>
                  ) : (
                    deals.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4 text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-slate-900">
                            {d.crop_name} — {d.agreed_qty_kg} kg @ ₹{d.agreed_price_per_kg}/kg (₹{d.total_amount})
                          </p>
                          <p className="text-slate-600">
                            Buyer: {d.buyer_name} • Seller: {d.seller_name} • Protected Payment (Sandbox):{" "}
                            <strong className="uppercase">{d.escrow_status}</strong>
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(["held", "released", "disputed"] as const).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={async () => {
                                try {
                                  await updateDealEscrow(d.id, st);
                                  await loadAll();
                                  showToast(`Protected payment (Sandbox) status updated to ${st}`);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : "Failed to update payment status");
                                }
                              }}
                              className={`rounded-xl px-2.5 py-1 font-bold uppercase ${
                                d.escrow_status === st
                                  ? "bg-slate-900 text-white"
                                  : "border border-slate-300 bg-white text-slate-700"
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                          {d.logistics && (
                            <select
                              value={d.logistics.delivery_status}
                              onChange={async (e) => {
                                try {
                                  await updateLogisticsStatus(
                                    d.logistics!.id,
                                    e.target.value as "pickup_scheduled" | "picked_up" | "in_transit" | "delivered"
                                  );
                                  await loadAll();
                                  showToast("Logistics stage updated.");
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : "Failed to update logistics stage");
                                }
                              }}
                              className="rounded-xl border border-slate-300 px-2.5 py-1 font-bold"
                            >
                              <option value="pickup_scheduled">pickup_scheduled</option>
                              <option value="picked_up">picked_up</option>
                              <option value="in_transit">in_transit</option>
                              <option value="delivered">delivered</option>
                            </select>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: SMART POOLS */}
              {tab === "pools" && (
                <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-black text-slate-900">
                    Smart Supply Pooling Control ({pools.length})
                  </h2>
                  {pools.length === 0 ? (
                    <p className="text-xs text-slate-500">No pooled orders created yet.</p>
                  ) : (
                    pools.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-4 text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-slate-900">
                            {p.crop_name} — {p.secured_qty_kg}/{p.required_qty_kg} kg • Buyer: {p.buyer_name}
                          </p>
                          <p className="text-slate-600">
                            Weighted Avg ₹{p.weighted_avg_price_per_kg}/kg • Landed ₹{p.total_estimated_landed_cost} •
                            Payment: <strong className="uppercase">{p.payment_status}</strong>
                            {p.is_simulated ? " [SANDBOX]" : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-extrabold uppercase text-emerald-900">
                            {p.status.replace(/_/g, " ")}
                          </span>
                          {!["cancelled", "completed"].includes(p.status) && (
                            <button
                              type="button"
                              onClick={() =>
                                openConfirmModal({
                                  title: `Force Cancel Pool (${p.crop_name})?`,
                                  description: "Releases all reserved farmer inventory and marks pool cancelled.",
                                  confirmLabel: "Cancel Pool & Release Stock",
                                  danger: true,
                                  onConfirm: async () => {
                                    await cancelAdminPool(p.id);
                                    await loadAll();
                                    showToast(`Pool ${p.id} cancelled and stock released.`);
                                  },
                                })
                              }
                              className="rounded-xl bg-red-600 px-3 py-1 font-bold text-white hover:bg-red-700"
                            >
                              Cancel & Release Stock
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: LOTS, DISPUTES & PAYOUTS */}
              {tab === "settlements" && (
                <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-black text-slate-900">
                    Farmer Lots, Dispute Tribunal & Idempotent Payouts ({lots.length})
                  </h2>
                  {lots.length === 0 ? (
                    <p className="text-xs text-slate-500">No farmer lots created yet.</p>
                  ) : (
                    lots.map((lot) => (
                      <div
                        key={lot.id}
                        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="font-extrabold text-slate-900">
                              {lot.crop_name} • Farmer: {lot.farmer_name} → Buyer: {lot.buyer_name}
                            </p>
                            <p className="text-slate-600">
                              Agreed: {lot.agreed_qty_kg} kg @ ₹{lot.agreed_price_per_kg}/kg • Delivery:{" "}
                              <strong>{lot.delivery_status}</strong> • Quality: <strong>{lot.quality_status}</strong>
                              {lot.weighment_slip_no ? ` • Slip #${lot.weighment_slip_no}` : ""}
                            </p>
                            {lot.settlement && (
                              <p className="mt-1 font-bold text-emerald-800">
                                Net Payable: ₹{lot.settlement.net_payable_amount} • Status:{" "}
                                <span className="uppercase">{lot.settlement.status}</span>
                                {lot.settlement.payout_reference
                                  ? ` • Ref: ${lot.settlement.payout_reference} (${
                                      lot.settlement.is_simulated ? "SANDBOX" : "LIVE"
                                    })`
                                  : ""}
                              </p>
                            )}
                            {lot.dispute && (
                              <p className="mt-1 font-bold text-amber-800">
                                Dispute [{lot.dispute.status}]: {lot.dispute.reason}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {lot.settlement && lot.settlement.status === "eligible" && (
                              <button
                                type="button"
                                onClick={() =>
                                  openConfirmModal({
                                    title: `Execute Idempotent Payout (₹${lot.settlement!.net_payable_amount})?`,
                                    description: `Releases payout to ${lot.farmer_name} (${
                                      lot.settlement!.is_simulated ? "SANDBOX MODE" : "LIVE GATEWAY"
                                    }).`,
                                    confirmLabel: "Execute Payout",
                                    onConfirm: async () => {
                                      await triggerSettlementPayout(
                                        lot.settlement!.id,
                                        `ext_adm_pay_${lot.settlement!.id}`
                                      );
                                      await loadAll();
                                      showToast("Idempotent payout executed.");
                                    },
                                  })
                                }
                                className="rounded-xl bg-emerald-700 px-3 py-1.5 font-extrabold text-white hover:bg-emerald-800"
                              >
                                Execute Payout
                              </button>
                            )}
                            {lot.dispute && lot.dispute.status !== "resolved" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openConfirmModal({
                                      title: "Resolve Dispute: Release to Farmer",
                                      description: "Enter tribunal resolution notes & optional approved deduction.",
                                      confirmLabel: "Release to Farmer",
                                      withInputLabel: "Resolution Notes",
                                      defaultInput: "Verified weighment & dispatch evidence.",
                                      withNumberLabel: "Approved Deduction ₹ (0 for full release)",
                                      onConfirm: async (notes, deduction) => {
                                        await resolveDispute(
                                          lot.dispute!.id,
                                          deduction > 0 ? "apply_deduction" : "release_to_farmer",
                                          notes || "Released by Admin",
                                          deduction
                                        );
                                        await loadAll();
                                        showToast("Dispute resolved in favor of farmer release.");
                                      },
                                    })
                                  }
                                  className="rounded-xl bg-slate-900 px-3 py-1.5 font-extrabold text-white"
                                >
                                  Resolve / Release
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openConfirmModal({
                                      title: "Approve Refund for Rejected Lot?",
                                      description: "Logs refund for rejected lot quantity.",
                                      confirmLabel: "Approve Refund",
                                      danger: true,
                                      withInputLabel: "Refund Reason",
                                      defaultInput: "Quality mismatch confirmed via evidence.",
                                      onConfirm: async (notes) => {
                                        await resolveDispute(
                                          lot.dispute!.id,
                                          "approve_refund",
                                          notes || "Refund approved"
                                        );
                                        await loadAll();
                                        showToast("Refund approved and logged.");
                                      },
                                    })
                                  }
                                  className="rounded-xl bg-red-600 px-3 py-1.5 font-extrabold text-white"
                                >
                                  Approve Refund
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: TRADE CHAT OVERSIGHT */}
              {tab === "chats" && (
                <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-black text-slate-900">
                    Privacy-Safe Trade Chat Monitor ({chats.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Real active rooms between Buyers and Sellers (raw phone numbers remain masked & private).
                  </p>
                  {chats.length === 0 ? (
                    <p className="text-xs text-slate-500">No chat rooms active yet.</p>
                  ) : (
                    chats.map((c) => (
                      <div
                        key={c.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 p-3.5 text-xs"
                      >
                        <div>
                          <p className="font-extrabold text-slate-900">
                            {c.crop_name} • {c.buyer_name} ↔ {c.seller_name}
                          </p>
                          <p className="text-slate-600">
                            Latest: {c.last_message_preview || "No messages yet"}
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">
                          {c.messages_count} messages
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB: MANDI ORACLE */}
              {tab === "mandi" && (
                <div className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  <h2 className="text-base font-black text-slate-900">
                    Live Govt Mandi & AI Price Oracle Control
                  </h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await upsertMandiPrice({
                        crop_key: cropKey.trim().toLowerCase(),
                        display_name: cropDisplay.trim(),
                        category: cropCategory,
                        mandi_price_per_kg: Number(cropRate),
                        demand_trend: cropTrend,
                      });
                      setCropKey("");
                      setCropDisplay("");
                      setCropRate("");
                      await loadAll();
                      showToast("Live Mandi benchmark updated.");
                    }}
                    className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-6"
                  >
                    <input
                      required
                      value={cropKey}
                      onChange={(e) => setCropKey(e.target.value)}
                      placeholder="crop_key (e.g. potato)"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      required
                      value={cropDisplay}
                      onChange={(e) => setCropDisplay(e.target.value)}
                      placeholder="Display Name"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <select
                      value={cropCategory}
                      onChange={(e) => setCropCategory(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="vegetables">vegetables</option>
                      <option value="grains">grains</option>
                      <option value="fruits">fruits</option>
                      <option value="spices">spices</option>
                      <option value="pulses">pulses</option>
                    </select>
                    <input
                      required
                      type="number"
                      step="0.5"
                      value={cropRate}
                      onChange={(e) => setCropRate(e.target.value)}
                      placeholder="Rate ₹/kg"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <select
                      value={cropTrend}
                      onChange={(e) => setCropTrend(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    >
                      <option value="high">high</option>
                      <option value="moderate">moderate</option>
                      <option value="stable">stable</option>
                    </select>
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
                    >
                      Save Rate
                    </button>
                  </form>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {mandiPrices.map((mp) => (
                      <div
                        key={mp.crop_key}
                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setCropKey(mp.crop_key);
                            setCropDisplay(mp.display_name);
                            setCropCategory(mp.category);
                            setCropRate(String(mp.mandi_price_per_kg));
                            setCropTrend(mp.demand_trend);
                          }}
                          className="text-left"
                        >
                          <p className="font-bold text-slate-900">{mp.display_name}</p>
                          <p className="text-[10px] uppercase text-slate-500">
                            {mp.demand_trend} demand • {mp.source}
                          </p>
                        </button>
                        <div className="flex items-center gap-2">
                          <span className="font-black text-emerald-700">₹{mp.mandi_price_per_kg}/kg</span>
                          {mp.source === "admin_db" && (
                            <button
                              type="button"
                              title="Revert override"
                              onClick={async () => {
                                try {
                                  await deleteMandiOverride(mp.crop_key);
                                  await loadAll();
                                  showToast(`Reverted ${mp.display_name} to baseline rate.`);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : "Failed to revert mandi override");
                                }
                              }}
                              className="text-red-500 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB: SECURITY & AUDIT LOGS */}
              {tab === "security" && (
                <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-xs">
                  {secStatus && (
                    <div className="grid grid-cols-2 gap-3 rounded-2xl bg-slate-950 p-4 text-xs text-white sm:grid-cols-4">
                      <div>
                        <p className="text-slate-400">2FA + Scoped JWT</p>
                        <p className="mt-0.5 font-extrabold text-emerald-400">
                          Enforced ({secStatus.token_ttl_minutes}m)
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Brute-Force Policy</p>
                        <p className="mt-0.5 font-extrabold">
                          {secStatus.max_failed_attempts} tries → {secStatus.lockout_minutes}m Lock
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Failed Login Alerts</p>
                        <p className="mt-0.5 font-extrabold text-amber-400">
                          {secStatus.failed_logins_total} ({secStatus.lockout_events_total} locks)
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">KYC Photo Views Audited</p>
                        <p className="mt-0.5 font-extrabold text-emerald-400">
                          {secStatus.kyc_photo_views_total}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-black text-slate-900">
                      Immutable Security & Operations Audit Trail ({filteredLogs.length})
                    </h2>
                    <button
                      type="button"
                      onClick={exportAuditCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" /> Export Audit CSV
                    </button>
                  </div>

                  <div className="space-y-2 text-xs">
                    {filteredLogs.map((log) => (
                      <div key={log.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold uppercase text-slate-900">
                            {log.action} • {log.entity_type} #{log.entity_id}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Role: {log.actor_role} • {new Date(log.created_at).toLocaleString()}
                          </span>
                        </div>
                        {log.details_json && (
                          <p className="mt-1 font-mono text-[11px] text-slate-600">{log.details_json}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Protected KYC Photo Inspection Modal */}
      {kycPreviewUrl && kycPreviewUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Private Aadhaar KYC Review — {kycPreviewUser.name}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {kycPreviewUser.masked_aadhaar} • Logged in Immutable Audit Trail
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(kycPreviewUrl);
                  setKycPreviewUrl(null);
                  setKycPreviewUser(null);
                }}
              >
                <X className="h-5 w-5 text-slate-500" />
              </button>
            </div>
            <img
              src={kycPreviewUrl}
              alt="Private Aadhaar KYC"
              className="max-h-80 w-full rounded-2xl border bg-slate-50 object-contain"
            />
          </div>
        </div>
      )}

      {/* Step-Up Confirmation & Custom Notes Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
            <div className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5" />
              <h3 className="text-base font-black text-slate-900">{confirmState.title}</h3>
            </div>
            <p className="mt-2 text-xs text-slate-600">{confirmState.description}</p>

            {confirmState.withInputLabel && (
              <div className="mt-4">
                <label className="block text-xs font-bold text-slate-700">
                  {confirmState.withInputLabel}
                </label>
                <input
                  type="text"
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            )}

            {confirmState.withNumberLabel && (
              <div className="mt-3">
                <label className="block text-xs font-bold text-slate-700">
                  {confirmState.withNumberLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={modalNumber}
                  onChange={(e) => setModalNumber(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmState.onConfirm;
                  const noteCopy = modalNote;
                  const numCopy = Number(modalNumber || "0");
                  setConfirmState(null);
                  try {
                    await fn(noteCopy, numCopy);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Admin action failed");
                  }
                }}
                className={`rounded-xl px-4 py-2 text-xs font-extrabold text-white ${
                  confirmState.danger ? "bg-red-600 hover:bg-red-700" : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
