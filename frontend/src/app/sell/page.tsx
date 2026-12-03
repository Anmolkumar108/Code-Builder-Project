"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Camera, Loader2, CheckCircle2, TrendingUp } from "lucide-react";
import { useAppLanguage, useT } from "@/i18n/LanguageContext";
import {
  createListing,
  fetchCropAutoPreview,
  getStoredToken,
  getStoredUser,
  parseVoiceListing,
  resolveMediaUrl,
  suggestCropPrice,
} from "@/lib/api";
import type {
  CategoryType,
  PriceSuggestionOut,
  UnitType,
} from "@/lib/types";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { ReadAloudButton } from "@/components/ReadAloudButton";

export default function SellCropPage() {
  const { t } = useT();
  const { language } = useAppLanguage();
  const router = useRouter();

  const [isLoggedIn, setIsLoggedIn] = useState(true);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [voiceSuccess, setVoiceSuccess] = useState(false);
  const [parsingVoice, setParsingVoice] = useState(false);

  const [listingType, setListingType] = useState<"sell" | "buy">("sell");
  const [cropName, setCropName] = useState("");
  const [category, setCategory] = useState<CategoryType>("vegetables");
  const [qualityGrade, setQualityGrade] = useState<"A" | "B" | "Organic">("A");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<UnitType>("quintal");
  const [price, setPrice] = useState("");
  const [priceUnit, setPriceUnit] = useState<UnitType>("quintal");
  const [minPrice, setMinPrice] = useState("");
  const [minOrder, setMinOrder] = useState("10");
  const [minOrderUnit, setMinOrderUnit] = useState<UnitType>("kg");
  const [harvestDate, setHarvestDate] = useState("");
  const [availableFrom, setAvailableFrom] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [autoPreviewUrl, setAutoPreviewUrl] = useState<string | null>(null);

  const [advisor, setAdvisor] = useState<PriceSuggestionOut | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setIsLoggedIn(Boolean(getStoredToken()));
  }, []);

  useEffect(() => {
    const clean = cropName.trim();
    if (clean.length < 2) {
      setAdvisor(null);
      setAutoPreviewUrl(null);
      return;
    }
    const timer = setTimeout(() => {
      const user = getStoredUser();
      suggestCropPrice(clean, user?.district)
        .then((res) => setAdvisor(res))
        .catch(() => setAdvisor(null));
      fetchCropAutoPreview(clean, category)
        .then((prev) => setAutoPreviewUrl(prev.photo_url))
        .catch(() => setAutoPreviewUrl(null));
    }, 280);
    return () => clearTimeout(timer);
  }, [cropName, category]);

  const handleVoiceParse = async (spokenText: string) => {
    if (!spokenText.trim()) return;
    setVoiceTranscript(spokenText);
    setParsingVoice(true);
    setVoiceSuccess(false);
    setError(null);
    try {
      const parsed = await parseVoiceListing(spokenText, language);
      if (parsed.crop_name) setCropName(parsed.crop_name);
      if (
        parsed.category === "vegetables" ||
        parsed.category === "grains" ||
        parsed.category === "fruits" ||
        parsed.category === "spices" ||
        parsed.category === "pulses"
      ) {
        setCategory(parsed.category);
      }
      if (parsed.quantity !== null && parsed.quantity > 0) {
        setQuantity(String(parsed.quantity));
      }
      if (parsed.unit === "kg" || parsed.unit === "quintal") {
        setUnit(parsed.unit);
      }
      if (parsed.price !== null && parsed.price > 0) {
        setPrice(String(parsed.price));
      }
      if (parsed.price_unit === "kg" || parsed.price_unit === "quintal") {
        setPriceUnit(parsed.price_unit);
      }
      setVoiceSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setParsingVoice(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!getStoredToken()) {
      router.push("/auth");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("listing_type", listingType);
      fd.append("crop_name", cropName.trim());
      fd.append("category", category);
      fd.append("quality_grade", qualityGrade);
      fd.append("quantity", quantity);
      fd.append("unit", unit);
      fd.append("price", price);
      fd.append("price_unit", priceUnit);
      if (minPrice.trim()) fd.append("min_price", minPrice.trim());
      const user = getStoredUser();
      if (user?.latitude != null && user?.longitude != null) {
        fd.append("photo_geo_lat", String(user.latitude));
        fd.append("photo_geo_lng", String(user.longitude));
      }
      fd.append("min_order", minOrder || "10");
      fd.append("min_order_unit", minOrderUnit);
      if (harvestDate) fd.append("harvest_date", harvestDate);
      if (availableFrom) fd.append("available_from", availableFrom);
      if (description.trim()) fd.append("description", description.trim());
      for (const file of photos) {
        fd.append("photos", file);
      }

      const created = await createListing(fd);
      router.push(`/listings/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setSubmitting(false);
    }
  };

  const numericPrice = Number(price || 0);
  const pricePerKgPreview =
    numericPrice > 0
      ? priceUnit === "quintal"
        ? (numericPrice / 100).toFixed(2)
        : numericPrice.toFixed(2)
      : null;
  const pricePerQtlPreview =
    numericPrice > 0
      ? priceUnit === "kg"
        ? (numericPrice * 100).toFixed(0)
        : numericPrice.toFixed(0)
      : null;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-kisan-900">{t("sellTitle")}</h1>
          <p className="mt-1 text-sm text-gray-600">{t("sellSubtitle")}</p>
        </div>
        <ReadAloudButton text={`${t("sellTitle")}. ${t("voiceSmartFillHint")}`} />
      </div>

      {!isLoggedIn && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
          <span>{t("loginRequiredToSell")}</span>
          <Link
            href="/auth"
            className="rounded-xl bg-kisan-600 px-4 py-2 text-xs font-bold text-white"
          >
            {t("login")} →
          </Link>
        </div>
      )}

      {/* Voice-to-Form Smart Fill Card */}
      <section className="rounded-3xl border-2 border-kisan-300 bg-gradient-to-br from-kisan-50 to-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-extrabold text-kisan-900">
              <Sparkles className="h-5 w-5 text-kisan-600" />
              <span>{t("voiceSmartFillTitle")}</span>
            </h2>
            <p className="mt-0.5 text-xs text-gray-600">{t("voiceSmartFillHint")}</p>
          </div>
          <VoiceMicButton
            label={t("speakToFill")}
            onTranscript={(spoken) => void handleVoiceParse(spoken)}
          />
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={voiceTranscript}
            onChange={(e) => setVoiceTranscript(e.target.value)}
            placeholder="2 quintal tamatar 25 rupaye kilo"
            data-testid="voice-transcript-input"
            className="min-h-12 flex-1 rounded-xl border border-kisan-200 bg-white px-3.5 text-sm"
          />
          <button
            type="button"
            disabled={parsingVoice || !voiceTranscript.trim()}
            onClick={() => void handleVoiceParse(voiceTranscript)}
            data-testid="parse-voice-btn"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-kisan-700 px-4 text-sm font-bold text-white hover:bg-kisan-800 disabled:opacity-50"
          >
            {parsingVoice && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{t("parseVoiceBtn")}</span>
          </button>
        </div>

        {voiceSuccess && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-kisan-700">
            <CheckCircle2 className="h-4 w-4" />
            <span>{t("voiceParsedSuccess")}</span>
          </p>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Main Crop Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-3xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("listingTypeLabel")}
            </label>
            <select
              value={listingType}
              onChange={(e) => setListingType(e.target.value as "sell" | "buy")}
              className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-semibold"
            >
              <option value="sell">{t("listingTypeSell")}</option>
              <option value="buy">{t("listingTypeBuy")}</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("cropNameLabel")} *
            </label>
            <input
              type="text"
              required
              value={cropName}
              onChange={(e) => setCropName(e.target.value)}
              placeholder="e.g. Tomato, Brinjal, Wheat"
              data-testid="sell-crop-name"
              className="min-h-12 w-full rounded-xl border border-gray-300 px-3.5 text-sm"
            />
          </div>
        </div>

        {/* Auto-Matched Product Photo Preview (updates immediately when cropName is entered) */}
        {autoPreviewUrl && (
          <div
            data-testid="auto-crop-photo-preview"
            className="flex flex-wrap items-center gap-4 rounded-2xl border border-kisan-200 bg-kisan-50/70 p-3.5"
          >
            <img
              src={resolveMediaUrl(autoPreviewUrl)}
              alt={cropName}
              className="h-20 w-24 shrink-0 rounded-xl border border-kisan-300 object-cover bg-white shadow-xs"
            />
            <div className="min-w-0 flex-1">
              <span className="inline-block rounded-full bg-kisan-700 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-white">
                Auto Product Photo Matched
              </span>
              <p className="mt-1 text-xs font-bold text-gray-900">
                Buyers will see this verified crop visual for <strong>{cropName}</strong> automatically if you don&apos;t upload a custom camera photo.
              </p>
              <p className="text-[11px] text-gray-500">
                Optional: upload your own real farm photo below to override.
              </p>
            </div>
          </div>
        )}

        {/* AI Fair Price Advisor Card */}
        {advisor && (
          <div
            data-testid="ai-fair-price-advisor"
            className="rounded-2xl border border-amber-300 bg-amber-50 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-amber-700" />
                <h3 className="text-sm font-extrabold text-amber-950">
                  {t("aiAdvisorTitle")} ({advisor.crop})
                </h3>
              </div>
              <ReadAloudButton
                compact
                text={`${t("aiAdvisorTitle")}. ${t("mandiBenchmark")} ₹${
                  advisor.mandi_ref_price_per_kg
                } ${t("perKg")}. ${t("suggestedFairRange")} ₹${
                  advisor.suggested_min_price_per_kg
                } - ₹${advisor.suggested_max_price_per_kg}. ${advisor.advisory}`}
              />
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
              <div className="rounded-xl bg-white p-2.5">
                <span className="text-gray-500">{t("mandiBenchmark")}</span>
                <p className="font-extrabold text-gray-900">
                  ₹{advisor.mandi_ref_price_per_kg}/kg
                </p>
              </div>
              <div className="rounded-xl bg-white p-2.5">
                <span className="text-gray-500">{t("suggestedFairRange")}</span>
                <p className="font-extrabold text-kisan-700">
                  ₹{advisor.suggested_min_price_per_kg} – ₹{advisor.suggested_max_price_per_kg}/kg
                </p>
              </div>
              <div className="rounded-xl bg-white p-2.5">
                <span className="text-gray-500">{t("demandTrend")}</span>
                <p className="font-extrabold text-amber-800">
                  {advisor.demand_trend === "high" ? t("highDemand") : t("mediumDemand")}
                </p>
              </div>
            </div>
            <p className="mt-2 text-xs font-medium text-amber-900">{advisor.advisory}</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("categoryLabel")}
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CategoryType)}
              data-testid="sell-category"
              className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
            >
              <option value="vegetables">{t("catVegetables")}</option>
              <option value="grains">{t("catGrains")}</option>
              <option value="fruits">{t("catFruits")}</option>
              <option value="spices">{t("catSpices")}</option>
              <option value="pulses">{t("catPulses")}</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("gradeLabel")}
            </label>
            <select
              value={qualityGrade}
              onChange={(e) => setQualityGrade(e.target.value as "A" | "B" | "Organic")}
              className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm"
            >
              <option value="A">{t("gradeA")}</option>
              <option value="B">{t("gradeB")}</option>
              <option value="Organic">{t("gradeOrganic")}</option>
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("quantityLabel")} *
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                required
                min="0.1"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                data-testid="sell-quantity"
                className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3 text-sm"
              />
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as UnitType)}
                data-testid="sell-unit"
                className="min-h-12 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold"
              >
                <option value="kg">{t("unitKg")}</option>
                <option value="quintal">{t("unitQuintal")}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("priceLabel")} (₹) *
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                required
                min="0.1"
                step="any"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                data-testid="sell-price"
                className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3 text-sm"
              />
              <select
                value={priceUnit}
                onChange={(e) => setPriceUnit(e.target.value as UnitType)}
                data-testid="sell-price-unit"
                className="min-h-12 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold"
              >
                <option value="kg">{t("perKg")}</option>
                <option value="quintal">{t("perQuintal")}</option>
              </select>
            </div>
            {pricePerKgPreview && pricePerQtlPreview && (
              <p className="mt-1 text-xs font-semibold text-kisan-700">
                = ₹{pricePerKgPreview}/kg • ₹{pricePerQtlPreview}/quintal
              </p>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-gray-700">
              न्यूनतम स्वीकार्य कीमत (Min Price ₹/{priceUnit === "quintal" ? "क्विंटल" : "kg"})
            </label>
            <input
              type="number"
              min="0.1"
              step="any"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="वैकल्पिक (जैसे 1850)"
              className="min-h-11 w-full rounded-xl border border-gray-300 px-3 text-sm"
            />
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-900">
            🛡️ <strong>नकली लिस्टिंग सुरक्षा:</strong> नए असत्यापित खातों के लिए अधिकतम 500 kg (5 क्विंटल) की सीमा और डुप्लिकेट फ़ोटो जाँच सक्रिय है।
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("minOrderLabel")}
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min="0.1"
                step="any"
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value)}
                className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3 text-sm"
              />
              <select
                value={minOrderUnit}
                onChange={(e) => setMinOrderUnit(e.target.value as UnitType)}
                className="min-h-12 rounded-xl border border-gray-300 bg-white px-3 text-sm font-bold"
              >
                <option value="kg">{t("unitKg")}</option>
                <option value="quintal">{t("unitQuintal")}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              Pickup Available From Date *
            </label>
            <input
              type="date"
              required
              value={availableFrom}
              onChange={(e) => setAvailableFrom(e.target.value)}
              data-testid="sell-available-from"
              className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm font-semibold"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[
                { label: "Ready Today", days: 0 },
                { label: "+2 Days", days: 2 },
                { label: "+5 Days", days: 5 },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    const dt = new Date(Date.now() + opt.days * 86400000)
                      .toISOString()
                      .slice(0, 10);
                    setAvailableFrom(dt);
                  }}
                  className="rounded-lg border border-kisan-200 bg-kisan-50 px-2 py-0.5 text-[11px] font-bold text-kisan-800 hover:bg-kisan-100"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-bold text-gray-800">
              {t("harvestDateLabel")}
            </label>
            <input
              type="date"
              value={harvestDate}
              onChange={(e) => setHarvestDate(e.target.value)}
              className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-bold text-gray-800">
            {t("descriptionLabel")}
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-xl border border-gray-300 p-3 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-bold text-gray-800">
            {t("photosLabel")}
          </label>
          <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-kisan-400 bg-kisan-50/40 px-4 text-sm text-kisan-900">
            <Camera className="h-5 w-5 text-kisan-600" />
            <span>
              {photos.length > 0 ? `${photos.length} selected` : t("photosLabel")}
            </span>
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => setPhotos(Array.from(e.target.files || []))}
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={submitting}
          data-testid="publish-listing-btn"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-kisan-600 px-5 font-extrabold text-white shadow-md hover:bg-kisan-700 disabled:opacity-60"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>{t("publishListing")}</span>
        </button>
      </form>
    </div>
  );
}

