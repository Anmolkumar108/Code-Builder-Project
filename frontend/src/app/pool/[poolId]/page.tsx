"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  MessageSquare,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import { useT, useAppLanguage } from "@/i18n/LanguageContext";
import { LotQualityDisputeModal } from "@/components/LotQualityDisputeModal";
import {
  approvePoolMaterialChange,
  cancelPoolOrder,
  checkPoolTimeouts,
  confirmPoolOrder,
  fetchPoolOrderDetail,
  fetchPoolPaymentSummary,
  initiatePoolPayment,
  openPoolOfferChat,
  sandboxConfirmPayment,
  sendPoolOffers,
} from "@/lib/api";
import type { FarmerLotItem, PoolOrderDetail, PoolPaymentSummary } from "@/lib/types";

export default function PoolOrderDetailPage() {
  const { t } = useT();
  const { language } = useAppLanguage();
  const params = useParams<{ poolId: string }>();
  const router = useRouter();
  const poolId = params.poolId;

  const translateStatus = (s: string) => {
    const key = `status_${s}`;
    const res = t(key);
    return res === key ? s.replace(/_/g, " ") : res;
  };

  const translateEventType = (ev: string) => {
    const key = `event_${ev}`;
    const res = t(key);
    return res === key ? ev.toUpperCase() : res;
  };

  const translateActivityMsg = (msg: string) => {
    if (language !== "hi") return msg;
    return msg
      .replace(/^Full ([\d.]+) kg secured! Review farmer breakdown to confirm\.$/i, "पूरे $1 किलो सुरक्षित हो गए! पक्का करने के लिए किसान विवरण जांचें।")
      .replace(/^Farmer confirmed ([\d.]+) kg @ ₹([\d.]+)\/kg\.$/i, "किसान ने $1 किलो @ ₹$2/किलो पक्का किया।")
      .replace(/^Farmer accepted ([\d.]+) kg \(partial\)\. Searching replacement for remaining ([\d.]+) kg\.$/i, "किसान ने $1 किलो (आंशिक) स्वीकार किया। बाकी $2 किलो के लिए अन्य किसान खोजे जा रहे हैं।")
      .replace(/^Automatic replacement sent consent offers to (\d+) backup farmer\(s\) for ([\d.]+) kg\.$/i, "ऑटो-रिप्लेसमेंट द्वारा $2 किलो के लिए $1 अतिरिक्त किसान को ऑफर भेजा गया।")
      .replace(/^Automatic replacement search found no additional farmer for remaining ([\d.]+) kg\.$/i, "बाकी $1 किलो के लिए अभी कोई अतिरिक्त किसान नहीं मिला।")
      .replace(/^Could not find replacement for ([\d.]+) kg\.$/i, "$1 किलो के लिए विकल्प नहीं मिल सका।")
      .replace(/^Sent offers to (\d+) farmer\(s\) using (.+)\.$/i, "$1 किसान(ों) को ऑफर भेजे गए।")
      .replace(/^Sent consent offers to (\d+) matched farmer\(s\) \((.+)\)\.$/i, "$1 मेल खाने वाले किसान(ों) को सहमति ऑफर भेजे गए।")
      .replace(/^Smart pooling request created; select a matching combination to send farmer offers\.$/i, "स्मार्ट पूलिंग अनुरोध बन गया; किसानों को ऑफर भेजने के लिए विकल्प चुनें।")
      .replace(/^Buyer confirmed pooled order with (\d+) independent farmer lot\(s\)\. Proceed to payment\.$/i, "खरीदार ने $1 स्वतंत्र किसान लॉट के साथ ऑर्डर पक्का किया। अब भुगतान करें।");
  };

  const [pool, setPool] = useState<PoolOrderDetail | null>(null);
  const [paySummary, setPaySummary] = useState<PoolPaymentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inspectingLot, setInspectingLot] = useState<FarmerLotItem | null>(null);
  const [chosenStrategy, setChosenStrategy] = useState<"lowest_cost" | "closest" | "fastest">("lowest_cost");
  const [relaxPrice, setRelaxPrice] = useState("");
  const [relaxDist, setRelaxDist] = useState("");

  const handleOpenOfferChat = async (offerId: string) => {
    setBusyAction(`chat_${offerId}`);
    setError(null);
    try {
      const res = await openPoolOfferChat(offerId);
      router.push(`/chat/${res.chat_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open chat with seller.");
    } finally {
      setBusyAction(null);
    }
  };

  const loadPool = useCallback(async () => {
    try {
      setError(null);
      const data = await fetchPoolOrderDetail(poolId);
      setPool(data);
      setChosenStrategy((data.strategy as "lowest_cost" | "closest" | "fastest") || "lowest_cost");
      setRelaxPrice((prev) => prev || String(data.max_price_per_kg));
      setRelaxDist((prev) => prev || String(Math.max(data.max_distance_km, 300)));
      if (
        [
          "confirmed",
          "payment_authorized",
          "in_fulfilment",
          "partially_completed",
          "completed",
        ].includes(data.status)
      ) {
        const sum = await fetchPoolPaymentSummary(poolId).catch(() => null);
        setPaySummary(sum);
      } else {
        setPaySummary(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load pool order.");
    } finally {
      setLoading(false);
    }
  }, [poolId]);

  useEffect(() => {
    loadPool();
  }, [loadPool]);

  const handleCheckTimeouts = async () => {
    setBusyAction("timeouts");
    try {
      const updated = await checkPoolTimeouts(poolId);
      setPool(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Timeout sweep failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveChange = async (offerId: string, approve: boolean) => {
    setBusyAction(offerId);
    try {
      const updated = await approvePoolMaterialChange(poolId, offerId, approve);
      setPool(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to record decision.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPool = async (acceptPartial = false) => {
    setBusyAction("confirm");
    setError(null);
    try {
      const updated = await confirmPoolOrder(poolId, acceptPartial);
      setPool(updated);
      const sum = await fetchPoolPaymentSummary(poolId).catch(() => null);
      setPaySummary(sum);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot confirm pool order.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleRedispatchRemaining = async (useRelaxed = false) => {
    if (!pool) return;
    setBusyAction("redispatch");
    setError(null);
    try {
      const updated = await sendPoolOffers(
        poolId,
        chosenStrategy || (pool.strategy as "lowest_cost" | "closest" | "fastest") || "lowest_cost",
        720,
        useRelaxed && relaxPrice ? Number(relaxPrice) : undefined,
        useRelaxed && relaxDist ? Number(relaxDist) : undefined
      );
      setPool(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No additional matching sellers available right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelPool = async () => {
    setBusyAction("cancel");
    try {
      const updated = await cancelPoolOrder(poolId);
      setPool(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot cancel pool order.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleInitiatePayment = async () => {
    setBusyAction("pay_init");
    setError(null);
    try {
      const idemKey = `pool_${poolId}_${Date.now()}`;
      await initiatePoolPayment(poolId, idemKey);
      await loadPool();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment initiation failed.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSandboxOutcome = async (
    paymentId: string,
    outcome: "captured" | "failed"
  ) => {
    setBusyAction(`sbx_${outcome}`);
    setError(null);
    try {
      await sandboxConfirmPayment(
        paymentId,
        outcome,
        outcome === "captured" ? "Sandbox UPI / Test Card (Simulated)" : "Simulated Failure"
      );
      await loadPool();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sandbox payment update failed.");
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-gray-200 bg-white p-8 text-center text-sm font-semibold text-gray-500">
        Loading Smart Supply Pool details...
      </div>
    );
  }

  if (!pool) {
    return (
      <div className="rounded-3xl border border-red-200 bg-red-50 p-6 text-sm font-semibold text-red-700">
        {error || "Pool order not found."}
      </div>
    );
  }

  const pct = pool.required_qty_kg
    ? Math.min(100, Math.round((pool.secured_qty_kg / pool.required_qty_kg) * 100))
    : 0;

  const pendingMaterialOffers = pool.offers.filter(
    (o) => o.material_change_flag && !o.buyer_approved_change && o.status === "accepted"
  );

  const canConfirm =
    pool.remaining_qty_kg <= 0 &&
    !pool.needs_buyer_decision &&
    ["collecting_consent", "ready_for_confirmation"].includes(pool.status);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/pool/new"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-kisan-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> {t("backToSmartPool")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCheckTimeouts}
            disabled={busyAction === "timeouts"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
          >
            <Clock className="h-3.5 w-3.5" />
            {busyAction === "timeouts" ? t("checkingWord") : t("sweepTimeoutsBtn")}
          </button>
          <Link
            href="/farmer/pools?tab=buyer_lots"
            className="inline-flex items-center gap-1.5 rounded-xl bg-kisan-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-kisan-800"
          >
            ➡️ लॉट सेटलमेंट व लोडिंग डैशबोर्ड
          </Link>
          <button
            type="button"
            onClick={loadPool}
            className="inline-flex items-center gap-1.5 rounded-xl border border-kisan-200 bg-white px-3 py-1.5 text-xs font-bold text-kisan-800 hover:bg-kisan-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> {t("refreshLiveStatus")}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* Live Progress Tracker Header */}
      <section className="rounded-3xl border border-kisan-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="rounded-full bg-kisan-100 px-3 py-1 text-xs font-extrabold uppercase text-kisan-800">
              {translateStatus(pool.status)}
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-gray-900">
              {pool.crop_name} {t("poolOrderWord")} • {pool.required_qty_kg} {t("unitKg")} ({t("gradeWord")} {pool.required_grade})
            </h1>
            <p className="mt-1 text-xs text-gray-600">
              {t("maxBudgetWord")}: ₹{pool.max_price_per_kg}{t("perKg")} • {t("deliveryWord")}: {pool.delivery_address} (
              {pool.delivery_district}, {pool.delivery_state}) {t("byWord")}{" "}
              <strong>{pool.required_delivery_date}</strong>
            </p>
            {(pool as { lead_aggregator_name?: string | null }).lead_aggregator_name && (
              <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-teal-50 px-3 py-0.5 text-xs font-extrabold text-teal-800">
                🏢 लीड एग्रीगेटर (FPO/एजेंट): {(pool as { lead_aggregator_name?: string }).lead_aggregator_name}
              </p>
            )}
          </div>
          <div className="rounded-2xl bg-kisan-50 px-4 py-3 text-right">
            <p className="text-[11px] font-bold uppercase text-kisan-700">{t("totalEstLandedCost")}</p>
            <p className="text-2xl font-extrabold text-kisan-900">
              ₹{pool.total_estimated_landed_cost.toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-gray-600">
              {t("weightedAvgLabel")}: ₹{pool.weighted_avg_price_per_kg}{t("perKg")} (₹
              {Math.round(pool.weighted_avg_price_per_kg * 100)}/क्विंटल)
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="text-kisan-800">
              {t("securedWord")}: {pool.secured_qty_kg} {t("unitKg")} / {pool.required_qty_kg} {t("unitKg")} ({pct}%)
            </span>
            <span className={pool.remaining_qty_kg > 0 ? "text-amber-700" : "text-emerald-700"}>
              {t("remainingWord")}: {pool.remaining_qty_kg} {t("unitKg")} • {t("participatingFarmersWord")}:{" "}
              {pool.participating_farmers_count}
            </span>
          </div>
          <div className="mt-2 h-3.5 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-kisan-600 to-emerald-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {/* Material Change / Buyer Decision Alert */}
        {(pool.needs_buyer_decision || pendingMaterialOffers.length > 0) && (
          <div className="mt-5 rounded-2xl border border-amber-300 bg-amber-50 p-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              Buyer Approval Needed Before Finalizing
            </div>
            {pool.decision_reason && (
              <p className="mt-1 text-xs font-semibold text-amber-800">{pool.decision_reason}</p>
            )}
            {pendingMaterialOffers.length === 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {pool.remaining_qty_kg > 0 && (
                  <button
                    type="button"
                    disabled={busyAction === "redispatch"}
                    onClick={() => void handleRedispatchRemaining(false)}
                    className="rounded-xl bg-kisan-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-kisan-800 disabled:opacity-50"
                  >
                    🔄 बचे हुए {pool.remaining_qty_kg} kg के लिए नए किसानों को ऑफ़र भेजें
                  </button>
                )}
                {pool.secured_qty_kg > 0 && (
                  <button
                    type="button"
                    disabled={busyAction === "confirm"}
                    onClick={() => void handleConfirmPool(true)}
                    className="rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    ✅ मिली हुई {pool.secured_qty_kg} kg मात्रा पर ही पूल लॉक करें
                  </button>
                )}
              </div>
            )}
            <div className="mt-3 space-y-2">
              {pendingMaterialOffers.map((off) => (
                <div
                  key={off.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-gray-900">
                      {off.farmer_name || off.farmer_id} ({off.accepted_qty_kg} kg @ ₹
                      {off.farmer_counter_price_per_kg ?? off.offered_price_per_kg}/kg)
                    </p>
                    <p className="text-amber-800">
                      {off.material_change_reason || "Replacement/negotiation altered original terms."}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyAction === off.id}
                      onClick={() => handleApproveChange(off.id, true)}
                      className="rounded-xl bg-emerald-700 px-3 py-1.5 font-extrabold text-white hover:bg-emerald-800"
                    >
                      Approve Revised Terms
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === off.id}
                      onClick={() => handleApproveChange(off.id, false)}
                      className="rounded-xl bg-red-600 px-3 py-1.5 font-extrabold text-white hover:bg-red-700"
                    >
                      Decline & Re-Match
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Final Pooled Order Cost Breakdown & Confirm/Cancel */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-xs sm:grid-cols-5">
          <div>
            <p className="text-gray-500">{t("weightedProductRate")}</p>
            <p className="font-extrabold text-gray-900">₹{pool.weighted_avg_price_per_kg}{t("perKg")}</p>
          </div>
          <div>
            <p className="text-gray-500">{t("estTransportLabel")}</p>
            <p className="font-extrabold text-gray-900">₹{pool.estimated_transport_cost}</p>
          </div>
          <div>
            <p className="text-gray-500">{t("handlingChargesLabel")}</p>
            <p className="font-extrabold text-gray-900">₹{pool.handling_charges}</p>
          </div>
          <div>
            <p className="text-gray-500">{t("platformFeeLabel")}</p>
            <p className="font-extrabold text-gray-900">₹{pool.platform_fee}</p>
          </div>
          <div>
            <p className="text-gray-500">{t("totalLandedCostLabel")}</p>
            <p className="font-extrabold text-kisan-800">₹{pool.total_estimated_landed_cost}</p>
          </div>
        </div>

        {!["confirmed", "payment_authorized", "in_fulfilment", "partially_completed", "completed", "cancelled", "expired"].includes(
          pool.status
        ) && (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!canConfirm || busyAction === "confirm"}
              onClick={() => void handleConfirmPool(false)}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-700 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busyAction === "confirm" ? t("confirmingWord") : t("confirmPoolBtn")}
            </button>
            <button
              type="button"
              disabled={busyAction === "cancel"}
              onClick={handleCancelPool}
              className="inline-flex items-center gap-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-100"
            >
              <XCircle className="h-4 w-4" />
              {t("cancelPoolBtn")}
            </button>
          </div>
        )}
      </section>

      {/* Protected Payment Summary + Sandbox Payment Gateway Widget */}
      {paySummary && (
        <section className="rounded-3xl border border-indigo-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-extrabold text-amber-900">
                <CreditCard className="h-3.5 w-3.5" />
                SANDBOX / MOCK PAYMENT FLOW (Simulated Gateway — No Real Money / No RBI Nodal Custody)
              </span>
              <h2 className="mt-2 text-lg font-extrabold text-gray-900">
                {t("protectedPaymentTitle")}
              </h2>
              <p className="mt-0.5 text-xs text-gray-600">{paySummary.compliance_notice}</p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold text-gray-500">{t("totalPayableLabel")}</p>
              <p className="text-2xl font-extrabold text-indigo-900">
                ₹{paySummary.total_payable_amount.toLocaleString("en-IN")}
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-indigo-50/60 p-3 text-xs">
              <p className="text-gray-500">{t("produceSubtotalLabel")}</p>
              <p className="font-extrabold text-gray-900">₹{paySummary.subtotal_produce_amount}</p>
            </div>
            <div className="rounded-xl bg-indigo-50/60 p-3 text-xs">
              <p className="text-gray-500">{t("transportChargesLabel")}</p>
              <p className="font-extrabold text-gray-900">₹{paySummary.transport_charges}</p>
            </div>
            <div className="rounded-xl bg-indigo-50/60 p-3 text-xs">
              <p className="text-gray-500">{t("handlingPlatformLabel")}</p>
              <p className="font-extrabold text-gray-900">
                ₹{paySummary.handling_charges} + ₹{paySummary.other_charges}
              </p>
            </div>
            <div className="rounded-xl bg-indigo-50/60 p-3 text-xs">
              <p className="text-gray-500">{t("gatewayStatusLabel")}</p>
              <p className="font-extrabold uppercase text-indigo-800">
                {paySummary.existing_payment ? paySummary.existing_payment.status : "not initiated"}
              </p>
            </div>
          </div>

          {!paySummary.existing_payment && (
            <button
              type="button"
              onClick={handleInitiatePayment}
              disabled={busyAction === "pay_init"}
              className="mt-4 inline-flex items-center gap-2 rounded-2xl bg-indigo-700 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-indigo-800"
            >
              <CreditCard className="h-4 w-4" />
              {busyAction === "pay_init"
                ? t("creatingSandboxOrder")
                : t("initiatePaymentBtn")}
            </button>
          )}

          {paySummary.existing_payment &&
            paySummary.existing_payment.status === "initiated" && (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
                <span className="text-xs font-bold text-indigo-900">
                  {t("orderWord")} Ref: {paySummary.existing_payment.provider_order_ref}
                </span>
                <button
                  type="button"
                  disabled={busyAction === "sbx_captured"}
                  onClick={() =>
                    handleSandboxOutcome(paySummary.existing_payment!.id, "captured")
                  }
                  className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-emerald-800"
                >
                  {t("simulateCapturedBtn")}
                </button>
                <button
                  type="button"
                  disabled={busyAction === "sbx_failed"}
                  onClick={() => handleSandboxOutcome(paySummary.existing_payment!.id, "failed")}
                  className="rounded-xl bg-red-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-red-700"
                >
                  {t("simulateFailedBtn")}
                </button>
              </div>
            )}

          {paySummary.existing_payment &&
            ["captured", "partially_refunded", "refunded"].includes(
              paySummary.existing_payment.status
            ) && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
                <span>
                  Payment Ref: {paySummary.existing_payment.provider_payment_ref} • Mode: SIMULATED
                  SANDBOX • Refunded: ₹{paySummary.existing_payment.refunded_amount}
                </span>
                <span className="uppercase">{paySummary.existing_payment.status}</span>
              </div>
            )}
        </section>
      )}

      {/* Lot-Wise Delivery & Quality Verification (Once Confirmed) */}
      {pool.lots.length > 0 && (
        <section className="rounded-3xl border border-kisan-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-gray-900">
                {t("farmerLotsTitle")} ({pool.lots.length})
              </h2>
              <p className="text-xs text-gray-600">{t("farmerLotsDesc")}</p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            {pool.lots.map((lot) => (
              <div
                key={lot.id}
                className="flex flex-col justify-between rounded-2xl border border-gray-200 bg-gray-50/50 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-extrabold text-gray-900">
                        {lot.farmer_name || lot.farmer_id}
                        {lot.is_aadhaar_verified && (
                          <ShieldCheck className="h-4 w-4 text-emerald-600" />
                        )}
                      </p>
                      <p className="text-xs text-gray-500">
                        Agreed: <strong>{lot.agreed_qty_kg} kg</strong> @ ₹
                        {lot.agreed_price_per_kg}/kg (Grade {lot.agreed_grade})
                      </p>
                    </div>
                    <span className="rounded-full bg-kisan-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase text-kisan-800">
                      {lot.quality_status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-white p-2">
                      <span className="text-gray-500">Delivery:</span>{" "}
                      <strong className="uppercase">{lot.delivery_status.replace(/_/g, " ")}</strong>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <span className="text-gray-500">Settlement:</span>{" "}
                      <strong className="uppercase">{lot.settlement_status.replace(/_/g, " ")}</strong>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <span className="text-gray-500">Accepted / Rejected:</span>{" "}
                      <strong>
                        {lot.accepted_qty_kg} / {lot.rejected_qty_kg} kg
                      </strong>
                    </div>
                    <div className="rounded-xl bg-white p-2">
                      <span className="text-gray-500">Net Farmer Payout:</span>{" "}
                      <strong>
                        {lot.settlement ? `₹${lot.settlement.net_payable_amount}` : "Pending"}
                      </strong>
                    </div>
                  </div>

                  {lot.weighment_slip_no && (
                    <p className="mt-2 text-xs text-gray-600">
                      <Truck className="mr-1 inline h-3.5 w-3.5 text-kisan-700" />
                      Weighment Slip #{lot.weighment_slip_no} ({lot.delivered_qty_kg} kg)
                    </p>
                  )}
                  {lot.dispute && (
                    <p className="mt-2 rounded-xl bg-amber-50 p-2 text-xs font-semibold text-amber-900">
                      Dispute ({lot.dispute.status}): {lot.dispute.final_resolution || lot.dispute.reason}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectingLot(lot)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-kisan-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-kisan-800"
                  >
                    <PackageCheck className="h-4 w-4" />
                    {t("inspectVerifyLotBtn")}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === `chat_${lot.pool_offer_id}`}
                    onClick={() => void handleOpenOfferChat(lot.pool_offer_id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-kisan-300 bg-kisan-50 px-3 py-2 text-xs font-extrabold text-kisan-800 hover:bg-kisan-100 disabled:opacity-50"
                  >
                    <MessageSquare className="h-4 w-4" />
                    {t("chatNow")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Matching Strategy Selection & Send Offers (When Pool Created Without Dispatched Offers) */}
      {pool.offers.length === 0 &&
        ["matching", "awaiting_buyer_approval"].includes(pool.status) && (
          <section className="rounded-3xl border-2 border-kisan-300 bg-white p-6 shadow-sm space-y-4">
            <div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-[11px] font-extrabold text-amber-900">
                चरण 2: किसान चुनें और ऑफ़र भेजें
              </span>
              <h2 className="mt-2 text-lg font-extrabold text-gray-900">
                {language === "hi"
                  ? "उपलब्ध किसान पूल संयोजन (Combinations)"
                  : "Select Matched Farmer Combination to Send Offers"}
              </h2>
            </div>

            {pool.diagnostics && (
              <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-bold text-amber-950">
                ⚠️ {pool.diagnostics}
              </div>
            )}

            <div className="space-y-3">
              {pool.combinations.map((combo) => {
                const active = chosenStrategy === combo.strategy;
                return (
                  <div
                    key={combo.strategy}
                    onClick={() => setChosenStrategy(combo.strategy)}
                    className={`cursor-pointer rounded-2xl border p-4 transition ${
                      active
                        ? "border-kisan-600 bg-kisan-50/70 ring-2 ring-kisan-200"
                        : "border-gray-200 bg-white hover:border-kisan-300"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="rounded-lg bg-kisan-700 px-2.5 py-1 text-xs font-extrabold text-white">
                          {combo.label}
                        </span>
                        <span className="ml-2 text-xs font-bold text-gray-800">
                          {combo.farmer_count} किसान • {combo.fulfillable_qty_kg} kg उपलब्ध
                        </span>
                      </div>
                      <span className="text-sm font-extrabold text-kisan-900">
                        पहुँच लागत: ₹{combo.total_estimated_landed_cost.toLocaleString("en-IN")} (₹
                        {combo.landed_per_quintal ?? Math.round(combo.weighted_avg_price_per_kg * 100)}/क्विंटल)
                      </span>
                    </div>
                    {combo.allocations.length > 0 && (
                      <div className="mt-3 grid gap-2 sm:grid-cols-2">
                        {combo.allocations.map((a) => (
                          <div key={a.listing_id} className="flex items-center justify-between rounded-xl border bg-white px-3 py-2 text-xs">
                            <span>
                              <strong>{a.farmer_name}</strong> ({a.farmer_district}, {a.distance_km} km)
                            </span>
                            <span className="font-extrabold text-kisan-800">
                              {a.allocated_qty_kg} kg @ ₹{a.unit_price_per_kg}/kg
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {(pool.combinations.find((c) => c.strategy === chosenStrategy)?.allocations.length ?? 0) > 0 ? (
              <button
                type="button"
                disabled={busyAction === "redispatch"}
                onClick={() => void handleRedispatchRemaining(false)}
                className="w-full rounded-2xl bg-emerald-700 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-emerald-800 disabled:opacity-50"
              >
                {busyAction === "redispatch"
                  ? "किसानों को ऑफ़र भेजे जा रहे हैं..."
                  : `🚀 चुने गए किसानों को सहमति ऑफ़र भेजें (${chosenStrategy.replace("_", " ")})`}
              </button>
            ) : (
              <div className="rounded-2xl border border-kisan-200 bg-kisan-50/70 p-4 space-y-3">
                <p className="text-xs font-bold text-kisan-900">
                  कीमत सीमा (₹/kg) या दूरी (km) बढ़ाकर राज्य-भर से उपलब्ध किसान खोजें:
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700">अधिकतम कीमत (₹/kg)</label>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      value={relaxPrice}
                      onChange={(e) => setRelaxPrice(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700">अधिकतम दूरी (km)</label>
                    <input
                      type="number"
                      min="10"
                      max="2500"
                      value={relaxDist}
                      onChange={(e) => setRelaxDist(e.target.value)}
                      className="mt-1 w-full rounded-xl border bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={busyAction === "redispatch"}
                      onClick={() => void handleRedispatchRemaining(true)}
                      className="w-full rounded-xl bg-kisan-700 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-kisan-800"
                    >
                      🔍 नए फ़िल्टर से खोजें व ऑफ़र भेजें
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

      {/* Individual Farmer Consent Offers */}
      <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-extrabold text-gray-900">
          {t("individualOffersTitle")} ({pool.offers.length})
        </h2>
        <div className="mt-3 space-y-2.5">
          {pool.offers.map((off) => (
            <div
              key={off.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 p-3.5 text-xs"
            >
              <div>
                <p className="flex items-center gap-1.5 font-extrabold text-gray-900">
                  {off.farmer_name || off.farmer_id}
                  {off.is_replacement && (
                    <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold text-blue-800">
                      {t("autoReplacementBadge")}
                    </span>
                  )}
                </p>
                <p className="text-gray-500">
                  {off.farmer_district || "-"} • {off.distance_km ?? 0} km • {t("requestedWord")}:{" "}
                  {off.requested_qty_kg} {t("unitKg")} @ ₹{off.offered_price_per_kg}{t("perKg")} • {t("acceptedWord")}:{" "}
                  <strong>{off.accepted_qty_kg} {t("unitKg")}</strong>
                  {off.farmer_counter_price_per_kg
                    ? ` (${t("counterWord")} ₹${off.farmer_counter_price_per_kg}${t("perKg")})`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {(off.status === "accepted" || off.status === "partial_accepted") && (
                  <button
                    type="button"
                    disabled={busyAction === `chat_${off.id}`}
                    onClick={() => void handleOpenOfferChat(off.id)}
                    data-testid={`offer-chat-btn-${off.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-kisan-700 px-3 py-1.5 text-[11px] font-extrabold text-white shadow-xs hover:bg-kisan-800 disabled:opacity-50"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    {busyAction === `chat_${off.id}` ? t("loading") : t("chatWithSellerBtn")}
                  </button>
                )}
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase ${
                    off.status === "accepted" || off.status === "partial_accepted"
                      ? "bg-emerald-100 text-emerald-900"
                      : off.status === "rejected"
                      ? "bg-red-100 text-red-800"
                      : "bg-gray-100 text-gray-800"
                  }`}
                >
                  {translateStatus(off.status)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Meaningful Activity Log */}
      {pool.activities.length > 0 && (
        <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-extrabold text-gray-900">{t("orderProgressTitle")}</h2>
          <ul className="mt-3 space-y-2 text-xs text-gray-700">
            {pool.activities.map((act) => (
              <li key={act.id} className="rounded-xl bg-gray-50 px-3 py-2">
                <strong className="uppercase text-kisan-800">{translateEventType(act.event_type)}:</strong>{" "}
                {translateActivityMsg(act.message)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {inspectingLot && (
        <LotQualityDisputeModal
          lot={inspectingLot}
          onClose={() => setInspectingLot(null)}
          onUpdated={() => {
            loadPool();
          }}
        />
      )}
    </div>
  );
}
