"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Handshake,
  IndianRupee,
  MessageSquare,
  Package,
  RefreshCw,
  Truck,
  XCircle,
} from "lucide-react";
import { ReadAloudButton } from "@/components/ReadAloudButton";
import { useT } from "@/i18n/LanguageContext";
import {
  buyerConfirmLotLoaded,
  farmerConsentLotDispute,
  fetchBuyerPoolLots,
  fetchFarmerMyLots,
  fetchFarmerPoolOffers,
  fetchFarmerSettlementDashboard,
  getStoredUser,
  initiatePoolPayment,
  openPoolOfferChat,
  respondToPoolOffer,
  sandboxConfirmPayment,
  triggerLotShortfallAction,
  updateLotDelivery,
} from "@/lib/api";
import type {
  BuyerPoolSettlementGroup,
  FarmerIncomingOffer,
  FarmerLotItem,
  FarmerSettlementDashboard,
} from "@/lib/types";

type FarmerTab = "buyer_lots" | "offers" | "lots" | "settlements";

export default function FarmerPoolsPage() {
  const { t } = useT();
  const router = useRouter();
  const [tab, setTab] = useState<FarmerTab>("offers");
  const [loggedIn, setLoggedIn] = useState(false);
  const [offers, setOffers] = useState<FarmerIncomingOffer[]>([]);
  const [lots, setLots] = useState<FarmerLotItem[]>([]);
  const [buyerGroups, setBuyerGroups] = useState<BuyerPoolSettlementGroup[]>([]);
  const [dashboard, setDashboard] = useState<FarmerSettlementDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buyerNotice, setBuyerNotice] = useState<string | null>(null);
  const [loadedQtyMap, setLoadedQtyMap] = useState<Record<string, string>>({});

  const [partialQtyMap, setPartialQtyMap] = useState<Record<string, string>>({});
  const [counterPriceMap, setCounterPriceMap] = useState<Record<string, string>>({});
  const [deliveryStatusMap, setDeliveryStatusMap] = useState<Record<string, string>>({});
  const [deliveredQtyMap, setDeliveredQtyMap] = useState<Record<string, string>>({});
  const [weighmentSlipMap, setWeighmentSlipMap] = useState<Record<string, string>>({});
  const [weighmentNoteMap, setWeighmentNoteMap] = useState<Record<string, string>>({});
  const [photoUrlMap, setPhotoUrlMap] = useState<Record<string, string>>({});

  const loadAll = useCallback(async () => {
    const user = getStoredUser();
    if (!user) {
      setLoggedIn(false);
      setLoading(false);
      return;
    }
    setLoggedIn(true);
    setError(null);
    try {
      const [offData, lotData, setData, buyerData] = await Promise.all([
        fetchFarmerPoolOffers(),
        fetchFarmerMyLots(),
        fetchFarmerSettlementDashboard(),
        fetchBuyerPoolLots().catch(() => ({ items: [], is_sandbox: true })),
      ]);
      setOffers(offData);
      setLots(lotData);
      setDashboard(setData);
      setBuyerGroups(buyerData.items);
      if (typeof window !== "undefined") {
        const qpTab = new URLSearchParams(window.location.search).get("tab");
        if (qpTab === "buyer_lots" || (buyerData.items.length > 0 && offData.length === 0 && lotData.length === 0)) {
          setTab("buyer_lots");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load farmer pool data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleOfferAction = async (
    offer: FarmerIncomingOffer,
    action: "accept" | "reject" | "partial" | "negotiate" | "withdraw"
  ) => {
    setBusyId(offer.id);
    setError(null);
    const defaultPartialQty = Math.max(1, Math.floor(offer.requested_qty_kg * 0.5));
    const chosenPartialQty =
      action === "partial" || action === "negotiate"
        ? Number(
            partialQtyMap[offer.id] ??
              (action === "partial" && offer.requested_qty_kg > 1
                ? defaultPartialQty
                : offer.requested_qty_kg)
          )
        : undefined;
    if (
      action === "partial" &&
      (chosenPartialQty === undefined ||
        chosenPartialQty <= 0 ||
        chosenPartialQty >= offer.requested_qty_kg)
    ) {
      setError(
        `कम मात्रा (Partial Qty) 0 से अधिक और मांगी गई मात्रा (${offer.requested_qty_kg} kg) से कम होनी चाहिए।`
      );
      setBusyId(null);
      return;
    }
    try {
      await respondToPoolOffer(offer.id, {
        action,
        accepted_qty_kg: chosenPartialQty,
        counter_price_per_kg:
          action === "negotiate"
            ? Number(counterPriceMap[offer.id] || offer.offered_price_per_kg)
            : undefined,
      });
      await loadAll();
      window.dispatchEvent(new Event("kisansetu-pool-offers-changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit offer response.");
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateLotDelivery = async (lot: FarmerLotItem) => {
    setBusyId(lot.id);
    setError(null);
    try {
      const nextStatus = (deliveryStatusMap[lot.id] || lot.delivery_status) as
        | "order_accepted"
        | "preparing"
        | "ready_for_dispatch"
        | "dispatched"
        | "in_transit"
        | "delivered";
      const photoRaw = photoUrlMap[lot.id]?.trim();
      await updateLotDelivery(lot.id, {
        delivery_status: nextStatus,
        delivered_qty_kg: Number(deliveredQtyMap[lot.id] || lot.agreed_qty_kg),
        weighment_slip_no: weighmentSlipMap[lot.id]?.trim() || lot.weighment_slip_no || undefined,
        weighment_details: weighmentNoteMap[lot.id]?.trim() || lot.weighment_details || undefined,
        evidence_photos: photoRaw ? [photoRaw] : lot.evidence_photos,
      });
      await loadAll();
      window.dispatchEvent(new Event("kisansetu-pool-offers-changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update lot delivery.");
    } finally {
      setBusyId(null);
    }
  };

  const handleMutualConsent = async (lotId: string, agree: boolean) => {
    setBusyId(lotId);
    setError(null);
    try {
      await farmerConsentLotDispute(lotId, {
        agree,
        response_note: agree
          ? "Farmer accepted mutually adjusted rate."
          : "Farmer declined price reduction and requested Admin review / return.",
      });
      await loadAll();
      window.dispatchEvent(new Event("kisansetu-pool-offers-changed"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record mutual consent decision.");
    } finally {
      setBusyId(null);
    }
  };

  const handleBuyerDepositSandbox = async (poolOrderId: string) => {
    setBusyId(`pay_${poolOrderId}`);
    setError(null);
    setBuyerNotice(null);
    try {
      const tx = await initiatePoolPayment(poolOrderId, `deposit_${poolOrderId}_${Date.now()}`);
      await sandboxConfirmPayment(tx.id, "captured", "Sandbox Platform Deposit (Demo)");
      setBuyerNotice("✅ पूरा भुगतान प्लेटफ़ॉर्म पर जमा हो गया (SANDBOX)। अब लोड होने पर विक्रेता को पैसा भेजें।");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment deposit failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleBuyerConfirmLoaded = async (lotId: string, defaultQty: number) => {
    setBusyId(`load_${lotId}`);
    setError(null);
    setBuyerNotice(null);
    try {
      const qty = Number(loadedQtyMap[lotId] ?? defaultQty);
      const updated = await buyerConfirmLotLoaded(lotId, { loaded_qty_kg: qty });
      setBuyerNotice(
        `✅ ${qty} kg लोड कन्फ़र्म! विक्रेता को आधार-सीडेड पेमेंट (${updated.settlement?.payout_reference || "SANDBOX"}) जारी हो गया।`
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Loading confirmation failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleShortfallAction = async (
    lotId: string,
    action: "find_nearby_seller" | "refund_remaining"
  ) => {
    setBusyId(`sf_${lotId}_${action}`);
    setError(null);
    setBuyerNotice(null);
    try {
      const res = await triggerLotShortfallAction(lotId, action);
      setBuyerNotice(res.message);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shortfall action failed");
    } finally {
      setBusyId(null);
    }
  };

  if (!loggedIn && !loading) {
    return (
      <div className="rounded-3xl border border-amber-300 bg-amber-50 p-6 text-center">
        <h1 className="text-lg font-extrabold text-amber-950">{t("farmerOffersTitle")}</h1>
        <p className="mt-2 text-sm text-amber-900">
          Sign in as a Farmer (e.g., Ramesh, Anita, Mohan, Kavita) to view pooled purchase offers
          and track lot-wise settlements.
        </p>
        <Link
          href="/auth"
          className="mt-4 inline-block rounded-2xl bg-kisan-700 px-5 py-2.5 text-sm font-extrabold text-white"
        >
          Sign In to KisanSetu
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      <section className="rounded-3xl bg-gradient-to-br from-kisan-800 to-emerald-800 p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold">{t("farmerOffersTitle")}</h1>
            <p className="mt-1 text-xs text-kisan-100">
              Consent to pooled orders, upload delivery & weighment evidence, and track exact lot-wise
              farmer payouts.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <ReadAloudButton
              compact
              text={t("farmerOffersTitle")}
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
            />
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white hover:bg-white/25"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}
      {buyerNotice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-900">
          {buyerNotice}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(
          [
            {
              id: "buyer_lots",
              label: `खरीदार पूल व लॉट सेटलमेंट (${buyerGroups.length})`,
              icon: Package,
            },
            { id: "offers", label: `Pool Offers (${offers.length})`, icon: Handshake },
            { id: "lots", label: `My Delivery Lots (${lots.length})`, icon: Truck },
            {
              id: "settlements",
              label: `Settlement Dashboard (${dashboard?.transactions.length ?? 0})`,
              icon: IndianRupee,
            },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition ${
              tab === item.id
                ? "bg-kisan-700 text-white shadow-sm"
                : "border border-gray-200 bg-white text-gray-700 hover:bg-kisan-50"
            }`}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 0: BUYER POOL OFFER & LOT SETTLEMENT HUB */}
      {tab === "buyer_lots" && (
        <div className="space-y-5">
          {buyerGroups.length === 0 ? (
            <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              अभी कोई लॉक की गई खरीदार पूल डील नहीं है।{" "}
              <Link href="/pool/new" className="font-bold text-kisan-700 underline">
                नया स्मार्ट सप्लाई पूल बनाएं →
              </Link>
            </div>
          ) : (
            buyerGroups.map((grp) => (
              <div key={grp.pool_order_id} className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
                  <div>
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-extrabold text-amber-900">
                      SANDBOX / डेमो — सुरक्षित भुगतान (सैंडबॉक्स) + आधार-सीडेड पेआउट
                    </span>
                    <h2 className="mt-2 text-lg font-extrabold text-gray-900">
                      {grp.crop_name} • कुल ऑर्डर {grp.required_qty_kg} kg • अनुमानित लागत ₹{grp.total_estimated_landed_cost}
                    </h2>
                  </div>
                  {!grp.payment_deposited ? (
                    <button
                      type="button"
                      disabled={busyId === `pay_${grp.pool_order_id}`}
                      onClick={() => handleBuyerDepositSandbox(grp.pool_order_id)}
                      className="rounded-2xl bg-indigo-700 px-5 py-3 text-sm font-extrabold text-white hover:bg-indigo-800 disabled:opacity-50"
                    >
                      1️⃣ पूरा भुगतान प्लेटफ़ॉर्म में जमा करें (SANDBOX)
                    </button>
                  ) : (
                    <span className="rounded-2xl bg-emerald-100 px-4 py-2 text-xs font-extrabold text-emerald-900">
                      ✅ प्लेटफ़ॉर्म भुगतान जमा: ₹{grp.payment?.total_payable_amount} (Ref: {grp.payment?.provider_order_ref})
                      {grp.payment && grp.payment.refunded_amount > 0 && ` • रिफंड: ₹${grp.payment.refunded_amount}`}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {grp.lots.map((lot) => {
                    const isPaid = lot.settlement?.status === "paid";
                    const hasShortfall = lot.shortfall_kg > 0;
                    return (
                      <div key={lot.id} className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-base font-extrabold text-gray-900">
                              👨‍🌾 विक्रेता: {lot.farmer_name || lot.farmer_id}
                            </p>
                            <p className="text-xs text-gray-700">
                              सौदा मात्रा: <strong>{lot.agreed_qty_kg} kg</strong> @{" "}
                              <strong>₹{lot.agreed_price_per_kg}/kg</strong> • सौदा राशि:{" "}
                              <strong>₹{lot.agreed_amount}</strong>
                            </p>
                            <p className="text-xs text-gray-600">
                              खरीदार द्वारा प्राप्त/लोड मात्रा:{" "}
                              <strong>{lot.buyer_acknowledged ? `${lot.loaded_qty_kg} kg` : "अभी लोड की पुष्टि बाकी"}</strong>
                            </p>
                          </div>

                          {isPaid ? (
                            <span className="rounded-xl bg-emerald-100 px-3 py-2 text-xs font-extrabold text-emerald-900">
                              ✅ आधार-सीडेड भुगतान जारी: ₹{lot.settlement?.net_payable_amount} ({lot.settlement?.payout_reference})
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="number"
                                min="0.5"
                                max={lot.agreed_qty_kg}
                                step="any"
                                value={loadedQtyMap[lot.id] ?? String(lot.agreed_qty_kg)}
                                onChange={(e) =>
                                  setLoadedQtyMap((prev) => ({ ...prev, [lot.id]: e.target.value }))
                                }
                                className="w-28 rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                              />
                              <button
                                type="button"
                                disabled={!grp.payment_deposited || busyId === `load_${lot.id}`}
                                onClick={() => handleBuyerConfirmLoaded(lot.id, lot.agreed_qty_kg)}
                                className="rounded-xl bg-kisan-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-kisan-800 disabled:opacity-50"
                              >
                                2️⃣ सामान लोड हुआ — तुरंत भुगतान भेजें
                              </button>
                            </div>
                          )}
                        </div>

                        {hasShortfall && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs">
                            <span className="font-bold text-amber-950">
                              ⚠️ कम सामान लोड हुआ ({lot.shortfall_kg} kg बाकी • बची राशि ₹{lot.leftover_amount})
                              {lot.rejection_reason ? ` — ${lot.rejection_reason}` : ""}
                            </span>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={busyId === `sf_${lot.id}_find_nearby_seller`}
                                onClick={() => handleShortfallAction(lot.id, "find_nearby_seller")}
                                className="rounded-xl bg-kisan-700 px-3 py-1.5 font-extrabold text-white"
                              >
                                🔍 नज़दीकी अन्य विक्रेता खोजें
                              </button>
                              <button
                                type="button"
                                disabled={busyId === `sf_${lot.id}_refund_remaining`}
                                onClick={() => handleShortfallAction(lot.id, "refund_remaining")}
                                className="rounded-xl border border-indigo-400 bg-indigo-50 px-3 py-1.5 font-extrabold text-indigo-900"
                              >
                                💸 बचा पैसा रिफंड लें (SANDBOX)
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 1: FARMER INCOMING POOL OFFERS */}
      {tab === "offers" && (
        <div className="space-y-4">
          {offers.length === 0 ? (
            <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              No pooled purchase offers assigned to your account right now.
            </div>
          ) : (
            offers.map((off) => (
              <div
                key={off.id}
                className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-kisan-100 px-2.5 py-0.5 text-[11px] font-extrabold text-kisan-800">
                        {off.buyer_order_ref}
                      </span>
                      {off.is_replacement && (
                        <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-extrabold text-blue-800">
                          Replacement Request
                        </span>
                      )}
                      <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-gray-800">
                        {off.status}
                      </span>
                    </div>
                    <h2 className="mt-2 text-lg font-extrabold text-gray-900">
                      {off.crop_name} — Requested {off.requested_qty_kg} kg @ ₹
                      {off.offered_price_per_kg}/kg
                    </h2>
                    <p className="text-xs text-gray-600">
                      Buyer: <strong>{off.buyer_name}</strong> • Deliver to {off.delivery_district},{" "}
                      {off.delivery_state} by <strong>{off.required_delivery_date}</strong> •
                      Grade: {off.required_grade}
                    </p>
                  </div>
                  <ReadAloudButton
                    compact
                    text={`New offer from ${off.buyer_name} for ${off.requested_qty_kg} kg ${off.crop_name} at ${off.offered_price_per_kg} rupees per kg.`}
                  />
                </div>

                {off.status === "pending" && (
                  <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-600">
                          Partial Qty to Offer (kg)
                        </label>
                        <input
                          type="number"
                          step="0.5"
                          min="1"
                          max={off.requested_qty_kg}
                          value={
                            partialQtyMap[off.id] ??
                            String(
                              off.requested_qty_kg > 1
                                ? Math.max(1, Math.floor(off.requested_qty_kg * 0.5))
                                : off.requested_qty_kg
                            )
                          }
                          onChange={(e) =>
                            setPartialQtyMap((m) => ({ ...m, [off.id]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-bold"
                        />
                      </div>
                      {off.negotiation_enabled && (
                        <div>
                          <label className="block text-[11px] font-bold text-gray-600">
                            Negotiate Counter Rate (₹/kg)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min="1"
                            value={counterPriceMap[off.id] ?? String(off.offered_price_per_kg)}
                            onChange={(e) =>
                              setCounterPriceMap((m) => ({ ...m, [off.id]: e.target.value }))
                            }
                            className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-xs font-bold"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busyId === off.id}
                        onClick={() => handleOfferAction(off, "accept")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Accept Full ({off.requested_qty_kg} kg)
                      </button>
                      <button
                        type="button"
                        disabled={busyId === off.id}
                        onClick={() => handleOfferAction(off, "partial")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-kisan-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-kisan-800"
                      >
                        Offer Smaller Qty
                      </button>
                      {off.negotiation_enabled && (
                        <button
                          type="button"
                          disabled={busyId === off.id}
                          onClick={() => handleOfferAction(off, "negotiate")}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-amber-700"
                        >
                          Send Counter Price
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busyId === off.id}
                        onClick={() => handleOfferAction(off, "reject")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-extrabold text-red-700 hover:bg-red-100"
                      >
                        <XCircle className="h-4 w-4" /> Reject (Auto-Replace Silently)
                      </button>
                    </div>
                  </div>
                )}

                {(off.status === "accepted" || off.status === "partial_accepted") && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3 text-xs">
                    <span className="font-bold text-emerald-700">
                      Stock Reserved: {off.accepted_qty_kg} kg committed to buyer pool.
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === off.id}
                        onClick={async () => {
                          setBusyId(off.id);
                          try {
                            const chatRes = await openPoolOfferChat(off.id);
                            router.push(`/chat/${chatRes.chat_id}`);
                          } catch (err) {
                            setError(err instanceof Error ? err.message : "Failed to open chat.");
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-kisan-700 px-3 py-1.5 font-extrabold text-white hover:bg-kisan-800"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        {t("chatWithBuyerBtn")}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === off.id}
                        onClick={() => handleOfferAction(off, "withdraw")}
                        className="rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 font-bold text-red-700 hover:bg-red-100"
                      >
                        Withdraw Before Dispatch (Triggers Auto-Replacement)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: MY ASSIGNED LOTS & DELIVERY WORKFLOW */}
      {tab === "lots" && (
        <div className="space-y-4">
          {lots.length === 0 ? (
            <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
              No confirmed Farmer Lots yet. Lots appear once the buyer confirms a secured pool order.
            </div>
          ) : (
            lots.map((lot) => (
              <div
                key={lot.id}
                className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-gray-900">
                      <Package className="mr-1.5 inline h-5 w-5 text-kisan-700" />
                      {lot.crop_name} Lot • {lot.agreed_qty_kg} kg @ ₹{lot.agreed_price_per_kg}/kg
                    </h2>
                    <p className="text-xs text-gray-600">
                      Buyer: {lot.buyer_name} • Delivery Deadline: {lot.delivery_deadline} •
                      Quality: <strong className="uppercase">{lot.quality_status}</strong> •
                      Settlement: <strong className="uppercase">{lot.settlement_status}</strong>
                    </p>
                  </div>
                  <span className="rounded-full bg-kisan-100 px-3 py-1 text-xs font-extrabold uppercase text-kisan-800">
                    {lot.delivery_status.replace(/_/g, " ")}
                  </span>
                </div>

                {/* Mutual Consent Price Adjustment Alert */}
                {lot.dispute && lot.dispute.status === "awaiting_mutual_consent" && (
                  <div className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs">
                    <p className="flex items-center gap-1.5 font-extrabold text-amber-900">
                      <AlertTriangle className="h-4 w-4" />
                      Buyer Proposed Mutual Price Adjustment: ₹{lot.dispute.proposed_price_per_kg}
                      /kg (Your Consent Required)
                    </p>
                    <p className="mt-1 text-amber-800">
                      Reason: {lot.dispute.reason}{" "}
                      {lot.dispute.buyer_comments ? `— ${lot.dispute.buyer_comments}` : ""}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={busyId === lot.id}
                        onClick={() => handleMutualConsent(lot.id, true)}
                        className="rounded-xl bg-emerald-700 px-3.5 py-2 font-extrabold text-white"
                      >
                        Agree to ₹{lot.dispute.proposed_price_per_kg}/kg
                      </button>
                      <button
                        type="button"
                        disabled={busyId === lot.id}
                        onClick={() => handleMutualConsent(lot.id, false)}
                        className="rounded-xl bg-red-600 px-3.5 py-2 font-extrabold text-white"
                      >
                        Decline & Escalate to Admin
                      </button>
                    </div>
                  </div>
                )}

                {/* Delivery & Weighment Update Controls */}
                <div className="mt-4 grid grid-cols-1 gap-3 border-t border-gray-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600">
                      Delivery Stage
                    </label>
                    <select
                      value={deliveryStatusMap[lot.id] || lot.delivery_status}
                      onChange={(e) =>
                        setDeliveryStatusMap((m) => ({ ...m, [lot.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs font-bold"
                    >
                      <option value="order_accepted">Order Accepted</option>
                      <option value="preparing">Preparing</option>
                      <option value="ready_for_dispatch">Ready for Dispatch</option>
                      <option value="dispatched">Dispatched</option>
                      <option value="in_transit">In Transit</option>
                      <option value="delivered">Delivered</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600">
                      Delivered Qty (kg)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={deliveredQtyMap[lot.id] ?? String(lot.delivered_qty_kg || lot.agreed_qty_kg)}
                      onChange={(e) =>
                        setDeliveredQtyMap((m) => ({ ...m, [lot.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600">
                      Weighment Slip No.
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. WB-PAT-8821"
                      value={weighmentSlipMap[lot.id] ?? lot.weighment_slip_no ?? ""}
                      onChange={(e) =>
                        setWeighmentSlipMap((m) => ({ ...m, [lot.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600">
                      Dispatch Evidence Photo URL
                    </label>
                    <input
                      type="text"
                      placeholder="/media/sample.jpg"
                      value={photoUrlMap[lot.id] ?? lot.evidence_photos?.[0] ?? ""}
                      onChange={(e) =>
                        setPhotoUrlMap((m) => ({ ...m, [lot.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-gray-300 px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    placeholder="Weighment details / vehicle number..."
                    value={weighmentNoteMap[lot.id] ?? lot.weighment_details ?? ""}
                    onChange={(e) =>
                      setWeighmentNoteMap((m) => ({ ...m, [lot.id]: e.target.value }))
                    }
                    className="min-w-[220px] flex-1 rounded-xl border border-gray-300 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === lot.id}
                    onClick={() => handleUpdateLotDelivery(lot)}
                    className="rounded-xl bg-kisan-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-kisan-800"
                  >
                    {busyId === lot.id ? "Updating..." : "Update Delivery & Evidence"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: FARMER SETTLEMENT DASHBOARD */}
      {tab === "settlements" && dashboard && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              {
                label: "Completed Sales",
                val: `${dashboard.total_completed_sales_kg} kg`,
                tone: "bg-kisan-50 text-kisan-900",
              },
              {
                label: "Total Earned",
                val: `₹${dashboard.total_amount_earned}`,
                tone: "bg-emerald-50 text-emerald-900",
              },
              {
                label: "Pending Delivery",
                val: `₹${dashboard.amount_pending_delivery}`,
                tone: "bg-gray-100 text-gray-800",
              },
              {
                label: "Awaiting Quality Check",
                val: `₹${dashboard.amount_awaiting_acceptance}`,
                tone: "bg-blue-50 text-blue-900",
              },
              {
                label: "Eligible for Settlement",
                val: `₹${dashboard.amount_eligible_for_settlement}`,
                tone: "bg-amber-50 text-amber-900",
              },
              {
                label: "Paid (Settled)",
                val: `₹${dashboard.amount_paid}`,
                tone: "bg-emerald-100 text-emerald-950",
              },
              {
                label: "Disputed / Held",
                val: `₹${dashboard.disputed_amount}`,
                tone: "bg-red-50 text-red-900",
              },
            ].map((card) => (
              <div key={card.label} className={`rounded-2xl p-3.5 shadow-xs ${card.tone}`}>
                <p className="text-[11px] font-bold opacity-80">{card.label}</p>
                <p className="mt-1 text-lg font-extrabold">{card.val}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-extrabold text-gray-900">
              Lot-Wise Transparent Settlement Breakdown
            </h2>
            {dashboard.transactions.length === 0 ? (
              <p className="mt-3 text-xs text-gray-500">No settlement transactions recorded yet.</p>
            ) : (
              <table className="mt-3 w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-500">
                    <th className="py-2 pr-3">Crop / Buyer</th>
                    <th className="py-2 pr-3">Accepted / Agreed</th>
                    <th className="py-2 pr-3">Gross (₹)</th>
                    <th className="py-2 pr-3">Deductions + Fees</th>
                    <th className="py-2 pr-3">Net Payable</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2">Payout Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {dashboard.transactions.map((tx) => (
                    <tr key={tx.settlement_id}>
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-gray-900">{tx.crop_name}</p>
                        <p className="text-[11px] text-gray-500">{tx.buyer_name}</p>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">
                        {tx.accepted_qty_kg} / {tx.agreed_qty_kg} kg @ ₹{tx.agreed_price_per_kg}
                      </td>
                      <td className="py-2.5 pr-3 font-bold">₹{tx.gross_accepted_amount}</td>
                      <td className="py-2.5 pr-3 text-gray-600">
                        Ded ₹{tx.approved_deductions} • Comm ₹{tx.platform_commission} • Tax ₹
                        {tx.taxes_and_charges} • PG ₹{tx.provider_fee}
                      </td>
                      <td className="py-2.5 pr-3 font-extrabold text-emerald-800">
                        ₹{tx.net_payable_amount}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-extrabold uppercase">
                          {tx.status.replace(/_/g, " ")}
                        </span>
                      </td>
                      <td className="py-2.5 text-[11px] text-gray-600">
                        {tx.payout_reference
                          ? `${tx.payout_reference} ${tx.is_simulated ? "(Simulated)" : ""}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
