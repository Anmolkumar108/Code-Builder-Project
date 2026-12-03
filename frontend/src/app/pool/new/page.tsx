"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Layers,
  MapPin,
  Navigation,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
} from "lucide-react";
import { ReadAloudButton } from "@/components/ReadAloudButton";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";
import {
  createPoolOrder,
  fetchMyPoolOrders,
  getStoredUser,
  sendPoolOffers,
} from "@/lib/api";
import type { PoolCombination, PoolOrderDetail, PoolStrategy, WeightUnit } from "@/lib/types";

function defaultDeliveryDate(): string {
  const dt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  return dt.toISOString().slice(0, 10);
}

export default function NewPoolOrderPage() {
  const { t } = useT();
  const { language } = useAppLanguage();
  const hi = language === "hi";
  const router = useRouter();

  const [loggedIn, setLoggedIn] = useState(false);
  const [myPools, setMyPools] = useState<PoolOrderDetail[]>([]);
  const [cropName, setCropName] = useState("Potato");
  const [category, setCategory] = useState<
    "vegetables" | "grains" | "fruits" | "spices" | "pulses"
  >("vegetables");
  const [requiredQty, setRequiredQty] = useState("100");
  const [unit, setUnit] = useState<WeightUnit>("kg");
  const [maxPrice, setMaxPrice] = useState("20");
  const [priceUnit, setPriceUnit] = useState<WeightUnit>("kg");
  const [requiredGrade, setRequiredGrade] = useState<"A" | "B" | "Organic" | "any">("A");
  const [deliveryAddress, setDeliveryAddress] = useState("Kankarbagh Mandi Yard, Patna");
  const [deliveryDistrict, setDeliveryDistrict] = useState("Patna");
  const [deliveryState, setDeliveryState] = useState("Bihar");
  const [deliveryLat, setDeliveryLat] = useState<number | undefined>(25.5941);
  const [deliveryLng, setDeliveryLng] = useState<number | undefined>(85.1376);
  const [maxDistanceKm, setMaxDistanceKm] = useState("500");
  const [requiredDate, setRequiredDate] = useState(defaultDeliveryDate());
  const [specifications, setSpecifications] = useState(
    "Clean dry Grade-A table potatoes packed in 25kg/50kg breathable sacks."
  );
  const [strategy, setStrategy] = useState<PoolStrategy>("lowest_cost");
  const [negotiationEnabled, setNegotiationEnabled] = useState(true);
  const [offerTimeoutMinutes, setOfferTimeoutMinutes] = useState("720");

  const [gpsLoading, setGpsLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sendingOffers, setSendingOffers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewPool, setPreviewPool] = useState<PoolOrderDetail | null>(null);
  const [selectedStrategy, setSelectedStrategy] = useState<PoolStrategy>("lowest_cost");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const qpCrop = sp.get("crop");
      const qpQty = sp.get("qty");
      const qpMaxPrice = sp.get("max_price");
      if (qpCrop) setCropName(qpCrop);
      if (qpQty && Number(qpQty) > 0) setRequiredQty(qpQty);
      if (qpMaxPrice && Number(qpMaxPrice) > 0) setMaxPrice(qpMaxPrice);
    }
    const user = getStoredUser();
    setLoggedIn(Boolean(user));
    if (user) {
      fetchMyPoolOrders()
        .then(setMyPools)
        .catch(() => {});
    }
  }, []);

  const handleDetectGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Geolocation is not supported on this device.");
      return;
    }
    setGpsLoading(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        setDeliveryLat(lat);
        setDeliveryLng(lng);
        try {
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
          );
          if (resp.ok) {
            const data = await resp.json();
            const addr = data.address || {};
            setDeliveryDistrict(
              addr.state_district || addr.city || addr.town || deliveryDistrict
            );
            setDeliveryState(addr.state || deliveryState);
            setDeliveryAddress(data.display_name?.slice(0, 180) || deliveryAddress);
          }
        } catch {
          // keep coordinates even if reverse geocoding is blocked
        } finally {
          setGpsLoading(false);
        }
      },
      () => {
        setGpsLoading(false);
        setError("Unable to access GPS. Please enter your delivery district manually.");
      }
    );
  };

  const handleFindMatches = async (e: React.FormEvent, autoDispatch = false) => {
    e.preventDefault();
    if (!loggedIn) {
      setError(
        hi
          ? "स्मार्ट सप्लाई पूल ऑर्डर बनाने के लिए पहले खरीदार के रूप में लॉगिन करें।"
          : "Please sign in as a Buyer first to create a Smart Supply Pool order."
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const created = await createPoolOrder({
        crop_name: cropName.trim(),
        category,
        required_qty: Number(requiredQty),
        unit,
        max_price: Number(maxPrice),
        price_unit: priceUnit,
        required_grade: requiredGrade,
        delivery_address: deliveryAddress.trim(),
        delivery_district: deliveryDistrict.trim(),
        delivery_state: deliveryState.trim(),
        delivery_lat: deliveryLat,
        delivery_lng: deliveryLng,
        max_distance_km: Number(maxDistanceKm),
        required_delivery_date: requiredDate,
        specifications: specifications.trim() || undefined,
        strategy,
        negotiation_enabled: negotiationEnabled,
        offer_timeout_minutes: Number(offerTimeoutMinutes) || 720,
        auto_send_offers: autoDispatch,
      });
      if (autoDispatch && created.offers.length > 0) {
        router.push(`/pool/${created.id}`);
        return;
      }
      setPreviewPool(created);
      setSelectedStrategy(strategy);
      const refreshed = await fetchMyPoolOrders();
      setMyPools(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compute supply pool combinations.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDispatchOffers = async () => {
    if (!previewPool) return;
    const chosen = previewPool.combinations.find((c) => c.strategy === selectedStrategy);
    if (!chosen || chosen.allocations.length === 0) {
      setError(
        hi
          ? "इस कीमत/दूरी में कोई मेल खाता किसान नहीं मिला। कृपया अधिकतम कीमत या दूरी बढ़ाकर दोबारा खोजें।"
          : "No matching farmers found in this combination. Increase max price or distance and search again."
      );
      return;
    }
    setSendingOffers(true);
    setError(null);
    try {
      const updated = await sendPoolOffers(
        previewPool.id,
        selectedStrategy,
        Number(offerTimeoutMinutes) || 720
      );
      router.push(`/pool/${updated.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to dispatch offers to farmers.");
    } finally {
      setSendingOffers(false);
    }
  };

  const fillDemoScenario = () => {
    setCropName("Potato");
    setCategory("vegetables");
    setRequiredQty("100");
    setUnit("kg");
    setMaxPrice("20");
    setPriceUnit("kg");
    setRequiredGrade("A");
    setDeliveryAddress("Boring Road Mandi Hub, Patna");
    setDeliveryDistrict("Patna");
    setDeliveryState("Bihar");
    setDeliveryLat(25.5941);
    setDeliveryLng(85.1376);
    setMaxDistanceKm("150");
    setRequiredDate(defaultDeliveryDate());
    setSpecifications("100 kg Grade-A Patna Potatoes needed within 2 days.");
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-kisan-800 via-kisan-700 to-emerald-800 p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-kisan-100">
              <Layers className="h-3.5 w-3.5" />
              Rules-Based Multi-Farmer Smart Pooling
            </span>
            <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">{t("smartPoolTitle")}</h1>
            <p className="mt-1.5 text-sm text-kisan-100">{t("smartPoolSubtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ReadAloudButton
              compact
              text={`${t("smartPoolTitle")}. ${t("smartPoolSubtitle")}`}
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
            />
            <button
              type="button"
              onClick={fillDemoScenario}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-amber-950 shadow-sm hover:bg-amber-300"
            >
              <Sparkles className="h-4 w-4" />
              Demo: 100 kg Potato @ ₹20/kg
            </button>
          </div>
        </div>
      </section>

      {!loggedIn && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
          Please{" "}
          <Link href="/auth" className="font-extrabold underline">
            sign in as a Buyer
          </Link>{" "}
          to create a Smart Supply Pool order and send offers to verified farmers.
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Form Card */}
        <form
          onSubmit={(e) => void handleFindMatches(e, false)}
          className="space-y-4 rounded-3xl border border-kisan-200 bg-white p-6 shadow-sm lg:col-span-5"
        >
          <h2 className="text-lg font-extrabold text-kisan-900">1. Buyer Purchase Requirement</h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-gray-700">Product / Crop Name</label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="text"
                  value={cropName}
                  onChange={(e) => setCropName(e.target.value)}
                  required
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
                />
                <VoiceMicButton
                  size="sm"
                  onTranscript={(txt) => setCropName(txt)}
                  label="Speak crop name"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Category</label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(
                    e.target.value as "vegetables" | "grains" | "fruits" | "spices" | "pulses"
                  )
                }
                className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
              >
                <option value="vegetables">Vegetables</option>
                <option value="grains">Grains</option>
                <option value="fruits">Fruits</option>
                <option value="spices">Spices</option>
                <option value="pulses">Pulses</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700">Required Quantity</label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={requiredQty}
                  onChange={(e) => setRequiredQty(e.target.value)}
                  required
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
                />
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as WeightUnit)}
                  className="rounded-xl border border-gray-300 px-2 py-2 text-xs font-bold"
                >
                  <option value="kg">kg</option>
                  <option value="quintal">quintal</option>
                  <option value="ton">ton</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Max Acceptable Price (₹)</label>
              <div className="mt-1 flex gap-1.5">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  required
                  className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
                />
                <select
                  value={priceUnit}
                  onChange={(e) => setPriceUnit(e.target.value as WeightUnit)}
                  className="rounded-xl border border-gray-300 px-2 py-2 text-xs font-bold"
                >
                  <option value="kg">/kg</option>
                  <option value="quintal">/qtl</option>
                  <option value="ton">/ton</option>
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-700">Required Quality Grade</label>
              <select
                value={requiredGrade}
                onChange={(e) =>
                  setRequiredGrade(e.target.value as "A" | "B" | "Organic" | "any")
                }
                className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
              >
                <option value="A">Grade A (or Organic)</option>
                <option value="B">Grade B or Higher</option>
                <option value="Organic">Certified Organic Only</option>
                <option value="any">Any Grade</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700">Required Delivery Date</label>
              <input
                type="date"
                value={requiredDate}
                onChange={(e) => setRequiredDate(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-semibold"
              />
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-kisan-100 bg-kisan-50/60 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-kisan-900">
                <MapPin className="h-3.5 w-3.5" /> Delivery Location & Radius
              </span>
              <button
                type="button"
                onClick={handleDetectGps}
                disabled={gpsLoading}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-kisan-700 shadow-xs hover:bg-kisan-100"
              >
                <Navigation className="h-3 w-3" />
                {gpsLoading ? "Locating..." : "Auto GPS"}
              </button>
            </div>

            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Delivery Mandi / Warehouse Address"
              required
              className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={deliveryDistrict}
                onChange={(e) => setDeliveryDistrict(e.target.value)}
                placeholder="District"
                required
                className="rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                value={deliveryState}
                onChange={(e) => setDeliveryState(e.target.value)}
                placeholder="State"
                required
                className="rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
              />
              <input
                type="number"
                value={maxDistanceKm}
                onChange={(e) => setMaxDistanceKm(e.target.value)}
                min="10"
                max="2000"
                title="Max Distance (km)"
                className="rounded-xl border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700">Additional Specifications</label>
            <textarea
              rows={2}
              value={specifications}
              onChange={(e) => setSpecifications(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="flex items-center gap-2 font-semibold text-gray-700">
              <input
                type="checkbox"
                checked={negotiationEnabled}
                onChange={(e) => setNegotiationEnabled(e.target.checked)}
                className="h-4 w-4 accent-kisan-700"
              />
              Allow Price Negotiation
            </label>
            <div>
              <label className="block font-bold text-gray-700">Default Matching Priority</label>
              <select
                value={strategy}
                onChange={(e) => setStrategy(e.target.value as PoolStrategy)}
                className="mt-0.5 w-full rounded-lg border border-gray-300 px-2 py-1 text-xs font-semibold"
              >
                <option value="lowest_cost">Lowest Landed Cost</option>
                <option value="closest">Closest Farmers</option>
                <option value="fastest">Fastest Harvest/Dispatch</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-gray-700">Offer Deadline (mins)</label>
              <input
                type="number"
                min="5"
                max="2880"
                value={offerTimeoutMinutes}
                onChange={(e) => setOfferTimeoutMinutes(e.target.value)}
                className="mt-0.5 w-full rounded-lg border border-gray-300 px-2 py-1 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-kisan-700 px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-kisan-800 disabled:opacity-60"
            >
              <Layers className="h-4 w-4" />
              {submitting
                ? hi
                  ? "किसान खोजे जा रहे हैं..."
                  : "Searching..."
                : hi
                ? "1️⃣ मैच प्रीव्यू देखें"
                : "1️⃣ Preview Matches"}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={(e) => void handleFindMatches(e, true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {hi ? "🚀 सीधे खोजें व ऑफ़र भेजें" : "🚀 Match & Send Offers"}
            </button>
          </div>
        </form>

        {/* Right Panel: Matching Combinations Preview OR Recent Pools */}
        <div className="space-y-5 lg:col-span-7">
          {previewPool ? (
            <div className="rounded-3xl border border-kisan-200 bg-white p-6 shadow-sm">
              {previewPool.diagnostics && (
                <div className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-bold text-amber-950">
                  ⚠️ {previewPool.diagnostics}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
                <div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
                    PROPOSED COMBINATIONS • NOT CONFIRMED UNTIL FARMERS ACCEPT
                  </span>
                  <h2 className="mt-1.5 text-lg font-extrabold text-gray-900">
                    2. Choose Farmer Pool Strategy ({previewPool.required_qty_kg} kg {previewPool.crop_name})
                  </h2>
                </div>
                <Link
                  href={`/pool/${previewPool.id}`}
                  className="text-xs font-bold text-kisan-700 underline"
                >
                  Open Pool Room →
                </Link>
              </div>

              <div className="mt-4 space-y-4">
                {previewPool.combinations.map((combo: PoolCombination) => {
                  const active = selectedStrategy === combo.strategy;
                  return (
                    <div
                      key={combo.strategy}
                      onClick={() => setSelectedStrategy(combo.strategy)}
                      className={`cursor-pointer rounded-2xl border p-4 transition ${
                        active
                          ? "border-kisan-600 bg-kisan-50/70 ring-2 ring-kisan-200"
                          : "border-gray-200 bg-white hover:border-kisan-300"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-kisan-700 px-2.5 py-1 text-xs font-extrabold text-white">
                            {combo.label}
                          </span>
                          <span className="text-xs font-bold text-gray-700">
                            {combo.farmer_count} Farmers • {combo.fulfillable_qty_kg} kg Matched
                          </span>
                          {combo.shortfall_kg > 0 && (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                              Shortfall: {combo.shortfall_kg} kg
                            </span>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-extrabold text-kisan-900">
                            {hi ? "अनुमानित पहुँच लागत" : "Est. Landed"}: ₹
                            {combo.total_estimated_landed_cost.toLocaleString("en-IN")}
                          </p>
                          <p className="text-[11px] font-bold text-emerald-800">
                            पहुँच कीमत ₹{combo.landed_per_quintal ?? Math.round(combo.weighted_avg_price_per_kg * 100)}/क्विंटल
                          </p>
                          <p className="text-[11px] text-gray-500">
                            Avg ₹{combo.weighted_avg_price_per_kg}/kg • भाड़ा ₹
                            {combo.estimated_transport_cost} + नुकसान ₹{combo.estimated_spoilage_loss ?? 0} + शुल्क ₹{combo.platform_fee ?? 0}
                          </p>
                        </div>
                      </div>

                      {combo.allocations.length === 0 ? (
                        <p className="mt-3 text-xs font-semibold text-red-600">
                          No matching active listings found within ₹{previewPool.max_price_per_kg}/kg
                          and {previewPool.max_distance_km} km.
                        </p>
                      ) : (
                        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {combo.allocations.map((alloc) => (
                            <div
                              key={alloc.listing_id}
                              className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs"
                            >
                              <div>
                                <p className="flex items-center gap-1 font-bold text-gray-900">
                                  {alloc.farmer_name}
                                  {alloc.is_aadhaar_verified && (
                                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                                  )}
                                </p>
                                <p className="text-[11px] text-gray-500">
                                  {alloc.farmer_district} • {alloc.distance_km} km • Grade{" "}
                                  {alloc.quality_grade} • Trust {alloc.trust_score}
                                </p>
                                <p className="mt-0.5 text-[10px] font-bold text-emerald-700">
                                  {alloc.availability_status === "upcoming"
                                    ? `Pickup from ${alloc.available_from}`
                                    : "Ready for Pickup Now"}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="font-extrabold text-kisan-800">
                                  {alloc.allocated_qty_kg} kg
                                </p>
                                <p className="text-[11px] font-semibold text-gray-600">
                                  ₹{alloc.unit_price_per_kg}/kg
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {previewPool.lead_aggregator_name && (
                <p className="mt-3 rounded-xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-900">
                  🏢 लीड एग्रीगेटर (FPO/एजेंट): {previewPool.lead_aggregator_name}
                </p>
              )}

              <button
                type="button"
                onClick={handleDispatchOffers}
                disabled={
                  sendingOffers ||
                  !(
                    previewPool.combinations.find((c) => c.strategy === selectedStrategy)?.allocations
                      .length
                  )
                }
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-700 px-5 py-3.5 text-sm font-extrabold text-white shadow-md hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                {sendingOffers
                  ? hi
                    ? "किसानों को ऑफ़र भेजे जा रहे हैं..."
                    : "Sending Consent Offers..."
                  : hi
                  ? `चुने गए किसानों को सहमति ऑफ़र भेजें (${selectedStrategy.replace("_", " ")})`
                  : `Send Individual Consent Offers (${selectedStrategy.replace("_", " ")})`}
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-kisan-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-extrabold text-kisan-900">How Smart Supply Pooling Works</h2>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  {
                    icon: Users,
                    title: "Multi-Farmer Rule Matching",
                    desc: "Combines 2-6 verified farmers automatically if one farm cannot cover 100% of your required quantity.",
                  },
                  {
                    icon: CheckCircle2,
                    title: "Individual Farmer Consent",
                    desc: "Farmers can Accept, Reject, Offer Smaller Qty, or Negotiate. Nothing counts until consented & stock-reserved.",
                  },
                  {
                    icon: Truck,
                    title: "Auto-Replacement Engine",
                    desc: "Silent rejections, expired timers, or withdrawals trigger instant backup matching without spamming you.",
                  },
                  {
                    icon: ShieldCheck,
                    title: "Lot-Wise Verification & Payout",
                    desc: "Each farmer gets an independent FarmerLot. One disputed lot never freezes accepted farmers' payouts.",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-kisan-100 bg-kisan-50/50 p-4"
                  >
                    <item.icon className="h-5 w-5 text-kisan-700" />
                    <h3 className="mt-2 text-sm font-extrabold text-gray-900">{item.title}</h3>
                    <p className="mt-1 text-xs text-gray-600">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Buyer's Existing Pooled Orders */}
          <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-gray-900">My Pooled Purchase Orders</h2>
              <span className="text-xs font-bold text-gray-500">{myPools.length} orders</span>
            </div>
            {myPools.length === 0 ? (
              <p className="mt-3 text-xs text-gray-500">
                No pooled orders yet. Submit your requirement on the left to match verified farmers.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {myPools.map((p) => {
                  const pct = p.required_qty_kg
                    ? Math.min(100, Math.round((p.secured_qty_kg / p.required_qty_kg) * 100))
                    : 0;
                  return (
                    <Link
                      key={p.id}
                      href={`/pool/${p.id}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 p-3.5 transition hover:border-kisan-400 hover:bg-kisan-50/40"
                    >
                      <div>
                        <p className="text-sm font-extrabold text-gray-900">
                          {p.crop_name} — {p.required_qty_kg} kg (Grade {p.required_grade})
                        </p>
                        <p className="text-xs text-gray-500">
                          Secured: <strong>{p.secured_qty_kg} kg</strong> ({pct}%) • Farmers:{" "}
                          {p.participating_farmers_count} • Delivery: {p.required_delivery_date}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-kisan-100 px-2.5 py-1 text-[11px] font-extrabold uppercase text-kisan-800">
                          {p.status.replace(/_/g, " ")}
                        </span>
                        <ArrowRight className="h-4 w-4 text-kisan-700" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
