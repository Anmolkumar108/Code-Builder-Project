"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShoppingBag,
  Sprout,
  ShieldCheck,
  AlertTriangle,
  Star,
  MapPin,
  MessageSquare,
  ExternalLink,
  Lock,
  Loader2,
  X,
  Layers,
  PackageCheck,
  BellRing,
  CheckCircle2,
  XCircle,
  Scale,
  Calendar,
} from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  fetchFarmerPoolOffers,
  fetchMe,
  getStoredToken,
  getStoredUser,
  listMyChats,
  openPoolOfferChat,
  resolveMediaUrl,
  respondToPoolOffer,
  saveAuthSession,
  submitKyc,
} from "@/lib/api";
import { formatWeightBoth } from "@/lib/units";
import { isValidAadhaarVerhoeff } from "@/lib/verhoeff";
import type { ChatSummaryOut, FarmerIncomingOffer, UserMe } from "@/lib/types";
import { ReadAloudButton } from "@/components/ReadAloudButton";

export default function DashboardPage() {
  const { t } = useT();
  const router = useRouter();
  const [user, setUser] = useState<UserMe | null>(null);
  const [chats, setChats] = useState<ChatSummaryOut[]>([]);
  const [pendingOffers, setPendingOffers] = useState<FarmerIncomingOffer[]>([]);
  const [partialOpenId, setPartialOpenId] = useState<string | null>(null);
  const [partialQtyInput, setPartialQtyInput] = useState<Record<string, string>>({});
  const [partialNoteInput, setPartialNoteInput] = useState<Record<string, string>>({});
  const [offerBusyId, setOfferBusyId] = useState<string | null>(null);
  const [offerFeedback, setOfferFeedback] = useState<{
    type: "success" | "error";
    text: string;
    acceptedOfferId?: string;
  } | null>(null);
  const [kycOpen, setKycOpen] = useState(false);
  const [aadhaarNum, setAadhaarNum] = useState("");
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [kycLoading, setKycLoading] = useState(false);
  const [kycError, setKycError] = useState<string | null>(null);

  const loadPendingOffers = useCallback(async () => {
    if (!getStoredToken()) {
      setPendingOffers([]);
      return;
    }
    try {
      const allOffers = await fetchFarmerPoolOffers();
      setPendingOffers(allOffers.filter((o) => o.status === "pending"));
    } catch {
      // keep dashboard smooth on background refresh
    }
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    setUser(getStoredUser());
    if (!token) return;

    fetchMe()
      .then((me) => {
        saveAuthSession(token, me);
        setUser(me);
      })
      .catch(() => {});

    listMyChats()
      .then((items) => setChats(items))
      .catch(() => {});

    void loadPendingOffers();
    const timer = setInterval(() => {
      void loadPendingOffers();
    }, 20000);
    const onRefresh = () => {
      void loadPendingOffers();
    };
    window.addEventListener("kisansetu-auth-changed", onRefresh);
    window.addEventListener("kisansetu-pool-offers-changed", onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("kisansetu-auth-changed", onRefresh);
      window.removeEventListener("kisansetu-pool-offers-changed", onRefresh);
    };
  }, [loadPendingOffers]);

  const handleDashboardOfferResponse = async (
    offer: FarmerIncomingOffer,
    action: "accept" | "reject" | "partial"
  ) => {
    setOfferFeedback(null);
    let qtyToSend: number | undefined;
    if (action === "partial") {
      qtyToSend = Number(partialQtyInput[offer.id] || "0");
      if (!Number.isFinite(qtyToSend) || qtyToSend <= 0 || qtyToSend >= offer.requested_qty_kg) {
        setOfferFeedback({
          type: "error",
          text: `Please enter a quantity greater than 0 and less than ${offer.requested_qty_kg} kg.`,
        });
        return;
      }
    }

    setOfferBusyId(offer.id);
    try {
      await respondToPoolOffer(offer.id, {
        action,
        accepted_qty_kg: qtyToSend,
        note: action === "partial" ? partialNoteInput[offer.id]?.trim() || undefined : undefined,
      });
      setPartialOpenId(null);
      await loadPendingOffers();
      window.dispatchEvent(new Event("kisansetu-pool-offers-changed"));
      setOfferFeedback({
        type: "success",
        acceptedOfferId: action === "reject" ? undefined : offer.id,
        text:
          action === "accept"
            ? `Offer accepted for ${offer.requested_qty_kg} kg ${offer.crop_name} @ ₹${offer.offered_price_per_kg}/kg!`
            : action === "partial"
            ? `Confirmed ${qtyToSend} kg ${offer.crop_name}. Backup farmers are auto-matched for the remaining shortfall.`
            : `Offer declined. Smart Supply Pooling is automatically notifying backup farmers.`,
      });
    } catch (err) {
      setOfferFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to update pool offer response.",
      });
    } finally {
      setOfferBusyId(null);
    }
  };

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = aadhaarNum.replace(/\D/g, "");
    if (!isValidAadhaarVerhoeff(digits)) {
      setKycError(t("verhoeffInvalid"));
      return;
    }
    if (!aadhaarFile) {
      setKycError(t("aadhaarPhotoRequiredHint"));
      return;
    }
    setKycLoading(true);
    setKycError(null);
    try {
      const res = await submitKyc(digits, aadhaarFile);
      const token = getStoredToken();
      if (token && user) {
        const updated: UserMe = {
          ...user,
          is_aadhaar_verified: res.is_aadhaar_verified,
          masked_aadhaar: res.masked_aadhaar,
          trust_score: res.trust_score,
        };
        saveAuthSession(token, updated);
        setUser(updated);
      }
      setKycOpen(false);
    } catch (err) {
      setKycError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setKycLoading(false);
    }
  };

  const ownIdSpeech = user
    ? `${t("welcomeBack")} ${user.name}. ${
        user.is_aadhaar_verified ? t("aadhaarVerified") : t("notVerified")
      }. ${t("trustScore")} ${user.trust_score}. ${t("avgRating")} ${user.avg_rating}. ${t(
        "totalSold"
      )} ${user.total_sold_kg} ${t("unitKg")}.`
    : `${t("guestHeroTitle")}. ${t("guestHeroSubtitle")}`;

  return (
    <div className="space-y-6">
      {/* Hero / Greeting Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-kisan-800 via-kisan-700 to-kisan-600 p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-xl">
            {user ? (
              <>
                <p className="text-xs font-bold uppercase tracking-wider text-kisan-200">
                  {t("tagline")}
                </p>
                <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">
                  {t("welcomeBack")}, {user.name}! 👋
                </h1>
              </>
            ) : (
              <>
                <h1 className="text-2xl font-extrabold sm:text-3xl">
                  {t("guestHeroTitle")}
                </h1>
                <p className="mt-2 text-sm text-kisan-100">{t("guestHeroSubtitle")}</p>
                <Link
                  href="/auth"
                  className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-harvest-500 px-5 text-sm font-extrabold text-kisan-900 shadow hover:bg-harvest-100"
                >
                  {t("getStarted")} →
                </Link>
              </>
            )}
          </div>
          <ReadAloudButton text={ownIdSpeech} />
        </div>
      </section>

      {/* Live Smart Supply Pooling Offer Notifications Directly on Seller Dashboard */}
      {user && (pendingOffers.length > 0 || offerFeedback) && (
        <section
          data-testid="dashboard-pool-offer-notifications"
          className="space-y-3 rounded-3xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-orange-50/60 to-white p-5 shadow-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-sm">
                <BellRing className="h-5 w-5 animate-pulse" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-amber-950 sm:text-lg">
                  Smart Supply Pooling Offer Alert ({pendingOffers.length} Pending)
                </h2>
                <p className="text-xs text-amber-800">
                  Aapke liye bulk buyer offer aaya hai — yahin se Accept, Reject ya Kam Quantity confirm karein.
                </p>
              </div>
            </div>
            <Link
              href="/farmer/pools"
              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              View All Pools & Payouts →
            </Link>
          </div>

          {offerFeedback && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold ${
                offerFeedback.type === "success"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                  : "border-red-300 bg-red-50 text-red-800"
              }`}
            >
              <span>{offerFeedback.text}</span>
              {offerFeedback.acceptedOfferId && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await openPoolOfferChat(offerFeedback.acceptedOfferId!);
                      router.push(`/chat/${res.chat_id}`);
                    } catch {
                      router.push("/chats");
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-kisan-700 px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-kisan-800"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat with Buyer
                </button>
              )}
            </div>
          )}

          <div className="space-y-3">
            {pendingOffers.map((offer) => {
              const totalPayout = Math.round(offer.requested_qty_kg * offer.offered_price_per_kg);
              const isPartialOpen = partialOpenId === offer.id;
              const isBusy = offerBusyId === offer.id;
              const defaultHalf = Math.max(1, Math.round(offer.requested_qty_kg * 0.5));
              const speechSummary = `New Smart Pool offer for ${offer.crop_name}. Quantity ${offer.requested_qty_kg} kg at ${offer.offered_price_per_kg} rupees per kg. Total ${totalPayout} rupees. Buyer ${offer.buyer_name} from ${offer.delivery_district}.`;

              return (
                <div
                  key={offer.id}
                  data-testid={`dashboard-offer-${offer.id}`}
                  className="rounded-2xl border border-amber-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                          Order #{offer.buyer_order_ref}
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900">
                          Grade {offer.required_grade}
                        </span>
                        {offer.is_replacement && (
                          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                            Fast Backup Match
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1.5 text-base font-black text-gray-900">
                        {offer.crop_name} — Buyer: {offer.buyer_name}
                      </h3>
                      <p className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-gray-600">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-kisan-600" />
                          {offer.delivery_district}, {offer.delivery_state}
                          {offer.distance_km !== null ? ` (${offer.distance_km} km)` : ""}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5 text-amber-600" />
                          Delivery by: {offer.required_delivery_date}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <ReadAloudButton compact text={speechSummary} />
                    </div>
                  </div>

                  {/* Highlighted Quantity, Rate & Earnings Grid */}
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-amber-50/70 p-3 text-center">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-amber-800">Requested Qty</p>
                      <p className="text-sm font-black text-gray-900">{offer.requested_qty_kg} kg</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-amber-800">Offered Rate</p>
                      <p className="text-sm font-black text-emerald-700">₹{offer.offered_price_per_kg}/kg</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-amber-800">Est. Payout</p>
                      <p className="text-sm font-black text-gray-900">
                        ₹{totalPayout.toLocaleString("en-IN")}
                      </p>
                    </div>
                  </div>

                  {/* Instant 3 Action Buttons: Accept / Reject / Deliver Less Quantity */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDashboardOfferResponse(offer, "accept")}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Accept Full ({offer.requested_qty_kg} kg)
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (!partialQtyInput[offer.id]) {
                          setPartialQtyInput((prev) => ({
                            ...prev,
                            [offer.id]: String(defaultHalf),
                          }));
                        }
                        setPartialOpenId(isPartialOpen ? null : offer.id);
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-amber-950 hover:bg-amber-200 disabled:opacity-50"
                    >
                      <Scale className="h-3.5 w-3.5" />
                      Kam Quantity / Partial Deliver
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDashboardOfferResponse(offer, "reject")}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-700 hover:bg-red-100 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject Offer
                    </button>
                  </div>

                  {/* Inline Partial Quantity Input Drawer */}
                  {isPartialOpen && (
                    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <label className="block text-[11px] font-bold text-gray-700">
                          Kitni quantity deliver kar sakte hain? (0 se {offer.requested_qty_kg} kg ke beech)
                        </label>
                        <input
                          type="number"
                          min="1"
                          max={Math.max(1, offer.requested_qty_kg - 0.5)}
                          step="0.5"
                          value={partialQtyInput[offer.id] ?? String(defaultHalf)}
                          onChange={(e) =>
                            setPartialQtyInput((prev) => ({ ...prev, [offer.id]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold"
                        />
                      </div>
                      <div className="flex-1">
                        <label className="block text-[11px] font-bold text-gray-700">
                          Note (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Stock partial ready hai"
                          value={partialNoteInput[offer.id] || ""}
                          onChange={(e) =>
                            setPartialNoteInput((prev) => ({ ...prev, [offer.id]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDashboardOfferResponse(offer, "partial")}
                        className="min-h-10 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-amber-700 disabled:opacity-50"
                      >
                        Confirm Partial Qty
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Primary Buy / Sell Action Cards */}
      <section className="grid gap-4 sm:grid-cols-2">
        <Link
          href="/buy"
          data-testid="dashboard-buy-card"
          className="group flex min-h-32 flex-col justify-between rounded-3xl border-2 border-kisan-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-kisan-500 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-kisan-100 text-kisan-700">
              <ShoppingBag className="h-7 w-7" />
            </div>
            <span className="rounded-full bg-kisan-600 px-3 py-1 text-xs font-bold text-white">
              →
            </span>
          </div>
          <div className="mt-4">
            <h2 className="text-xl font-extrabold text-kisan-900">{t("buyCardTitle")}</h2>
            <p className="mt-1 text-sm text-gray-600">{t("buyCardSubtitle")}</p>
          </div>
        </Link>

        <Link
          href="/sell"
          data-testid="dashboard-sell-card"
          className="group flex min-h-32 flex-col justify-between rounded-3xl border-2 border-amber-200 bg-gradient-to-br from-amber-50 to-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-md"
        >
          <div className="flex items-center justify-between">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <Sprout className="h-7 w-7" />
            </div>
            <span className="rounded-full bg-amber-600 px-3 py-1 text-xs font-bold text-white">
              🎤 AI
            </span>
          </div>
          <div className="mt-4">
            <h2 className="text-xl font-extrabold text-gray-900">{t("sellCardTitle")}</h2>
            <p className="mt-1 text-sm text-gray-600">{t("sellCardSubtitle")}</p>
          </div>
        </Link>
      </section>

      {/* Smart Supply Pooling & Farmer Settlement Shortcuts */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/pool/new"
          className="group flex items-center justify-between gap-4 rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm transition hover:border-indigo-400 hover:shadow-md"
        >
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-extrabold text-indigo-800">
              <Layers className="h-3.5 w-3.5" /> Multi-Farmer Matching
            </span>
            <h3 className="mt-2 text-base font-extrabold text-gray-900">
              {t("smartPoolTitle")}
            </h3>
            <p className="mt-0.5 text-xs text-gray-600">{t("smartPoolSubtitle")}</p>
          </div>
          <span className="shrink-0 rounded-2xl bg-indigo-700 px-3.5 py-2 text-xs font-extrabold text-white group-hover:bg-indigo-800">
            {t("createPoolRequest")} →
          </span>
        </Link>

        <Link
          href="/farmer/pools"
          className="group flex items-center justify-between gap-4 rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm transition hover:border-emerald-400 hover:shadow-md"
        >
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
              <PackageCheck className="h-3.5 w-3.5" /> Consent & Payouts
            </span>
            <h3 className="mt-2 text-base font-extrabold text-gray-900">
              {t("farmerOffersTitle")}
            </h3>
            <p className="mt-0.5 text-xs text-gray-600">
              Accept/reject pooled buyer offers, upload weighment slips & view net lot payouts.
            </p>
          </div>
          <span className="shrink-0 rounded-2xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white group-hover:bg-emerald-800">
            Open →
          </span>
        </Link>
      </section>

      {/* Own ID & Trust Ledger Card */}
      {user && (
        <section
          data-testid="own-id-card"
          className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-gray-100 pb-4">
            <div className="flex items-center gap-3.5">
              {user.photo_url ? (
                <img
                  src={resolveMediaUrl(user.photo_url)}
                  alt={user.name}
                  className="h-16 w-16 rounded-2xl border border-kisan-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-kisan-600 text-2xl font-black text-white">
                  {user.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-kisan-700">
                  {t("ownIdTitle")}
                </p>
                <h2 className="text-xl font-extrabold text-gray-900">{user.name}</h2>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-600">
                  <MapPin className="h-3.5 w-3.5 text-kisan-600" />
                  <span>
                    {user.address_line}, {user.district}, {user.state}
                    {user.pincode ? ` - ${user.pincode}` : ""}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2">
              {user.is_aadhaar_verified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-kisan-100 px-3.5 py-1.5 text-xs font-bold text-kisan-800">
                  <ShieldCheck className="h-4 w-4 text-kisan-600" />
                  {t("aadhaarVerified")} ✅
                </span>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800">
                    <AlertTriangle className="h-4 w-4" />
                    {t("notVerified")} ⚠️
                  </span>
                  <button
                    type="button"
                    onClick={() => setKycOpen(true)}
                    className="min-h-10 rounded-xl bg-kisan-600 px-3 text-xs font-bold text-white hover:bg-kisan-700"
                  >
                    {t("verifyNow")}
                  </button>
                </div>
              )}
              <Link
                href={`/users/${user.id}`}
                className="inline-flex items-center gap-1 text-xs font-bold text-kisan-700 hover:underline"
              >
                <span>{t("viewPublicProfile")}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Trust & Ledger Metrics */}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-kisan-50 p-3.5">
              <p className="text-xs font-semibold text-kisan-800">{t("trustScore")}</p>
              <p className="mt-1 text-2xl font-black text-kisan-900">
                {user.trust_score}
                <span className="text-sm font-semibold text-gray-500">/100</span>
              </p>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-kisan-200">
                <div
                  className="h-full rounded-full bg-kisan-600"
                  style={{ width: `${Math.min(100, user.trust_score)}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-amber-50 p-3.5">
              <p className="text-xs font-semibold text-amber-800">{t("avgRating")}</p>
              <p className="mt-1 flex items-center gap-1 text-2xl font-black text-amber-900">
                <Star className="h-5 w-5 fill-amber-400 text-amber-500" />
                <span>{user.avg_rating.toFixed(1)}</span>
              </p>
              <p className="mt-1 text-xs text-gray-600">
                {user.rating_count} {t("reviewsCount")}
              </p>
            </div>

            <div className="rounded-2xl bg-gray-50 p-3.5">
              <p className="text-xs font-semibold text-gray-600">{t("totalSold")}</p>
              <p className="mt-1 text-lg font-extrabold text-gray-900">
                {formatWeightBoth(user.total_sold_kg)}
              </p>
              <p className="mt-1 text-xs text-gray-500">
                {t("totalBought")}: {formatWeightBoth(user.total_bought_kg)}
              </p>
            </div>

            <div className="rounded-2xl bg-gray-50 p-3.5">
              <p className="text-xs font-semibold text-gray-600">{t("totalDeals")}</p>
              <p className="mt-1 text-2xl font-black text-gray-900">{user.total_deals}</p>
            </div>
          </div>

          {/* Private Owner Masked Info */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 text-xs text-gray-700">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Lock className="h-3.5 w-3.5 text-kisan-700" />
              {t("privateOwnerNote")}:
            </span>
            <div className="flex flex-wrap gap-4 font-mono">
              {user.phone_masked && (
                <span>
                  {t("maskedPhone")}: <strong>{user.phone_masked}</strong>
                </span>
              )}
              {user.masked_aadhaar && (
                <span>
                  {t("maskedAadhaar")}: <strong>{user.masked_aadhaar}</strong>
                </span>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Active Chats Preview */}
      {user && (
        <section className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-gray-900">
              <MessageSquare className="h-5 w-5 text-kisan-600" />
              <span>{t("activeChats")}</span>
            </h2>
            <Link href="/chats" className="text-xs font-bold text-kisan-700 hover:underline">
              {t("navChats")} →
            </Link>
          </div>
          {chats.length === 0 ? (
            <p className="text-sm text-gray-500">{t("noActiveChats")}</p>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {chats.slice(0, 4).map((c) => (
                <Link
                  key={c.chat_id}
                  href={`/chat/${c.chat_id}`}
                  className="flex items-center justify-between rounded-2xl border border-gray-200 p-3 hover:border-kisan-400 hover:bg-kisan-50/40"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-gray-900">
                      {c.crop_name} • {c.other_user.name}
                    </p>
                    <p className="truncate text-xs text-gray-500">
                      {c.last_message || "..."}
                    </p>
                  </div>
                  <span className="ml-2 shrink-0 rounded-lg bg-kisan-100 px-2.5 py-1 text-xs font-bold text-kisan-800">
                    →
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Inline KYC Modal */}
      {kycOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleKycSubmit}
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <h3 className="text-lg font-bold">{t("verifyNow")}</h3>
              <button type="button" onClick={() => setKycOpen(false)}>
                <X className="h-5 w-5 text-gray-500" />
              </button>
            </div>
            <p className="mb-3 rounded-xl bg-kisan-50 p-2.5 text-xs font-medium text-kisan-900">
              {t("privacyBanner")}
            </p>
            {kycError && (
              <p className="mb-3 rounded-xl bg-red-50 p-2.5 text-xs text-red-700">{kycError}</p>
            )}
            <input
              type="text"
              required
              maxLength={14}
              value={aadhaarNum}
              onChange={(e) => setAadhaarNum(e.target.value)}
              placeholder="12-digit Aadhaar (e.g. 499118665242)"
              className="mb-3 min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
            />
            <input
              type="file"
              required
              accept="image/*"
              onChange={(e) => setAadhaarFile(e.target.files?.[0] || null)}
              className="mb-2 block w-full text-xs text-gray-600"
            />
            <p className="mb-4 text-[11px] font-medium text-gray-500">
              {t("aadhaarPhotoRequiredHint")}
            </p>
            <button
              type="submit"
              disabled={kycLoading}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kisan-600 font-bold text-white"
            >
              {kycLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{t("verifyNow")}</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

