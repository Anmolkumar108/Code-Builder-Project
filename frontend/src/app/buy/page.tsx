"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  SlidersHorizontal,
  ShieldCheck,
  AlertTriangle,
  Star,
  MapPin,
  MessageSquare,
  X,
  Loader2,
  Layers,
} from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  fetchListings,
  getOrCreateChat,
  getStoredToken,
  getStoredUser,
  reportListing,
  resolveMediaUrl,
} from "@/lib/api";
import { formatPriceByUnit, fromKg } from "@/lib/units";
import type { ListingOut, UnitType } from "@/lib/types";
import { VoiceMicButton } from "@/components/VoiceMicButton";
import { ReadAloudButton } from "@/components/ReadAloudButton";
import { PriceProofBar } from "@/components/PriceProofBar";

export default function BuyMarketplacePage() {
  const { t } = useT();
  const router = useRouter();
  const [listings, setListings] = useState<ListingOut[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chattingId, setChattingId] = useState<string | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserName, setCurrentUserName] = useState<string | null>(null);
  const [unit, setUnit] = useState<UnitType>("kg");
  const [listingTypeFilter, setListingTypeFilter] = useState<"all" | "sell" | "buy">("all");
  const [category, setCategory] = useState("all");
  const [availabilityFilter, setAvailabilityFilter] = useState<"all" | "available_now" | "upcoming">("all");
  const [searchQuery, setSearchQuery] = useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("q") || "";
    }
    return "";
  });
  const [minQty, setMinQty] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [popupOpen, setPopupOpen] = useState(false);

  const loadListings = useCallback(
    async (overrides?: {
      q?: string;
      listingType?: "all" | "sell" | "buy";
      category?: string;
      availability?: "all" | "available_now" | "upcoming";
      minQty?: string;
      maxPrice?: string;
      unit?: UnitType;
    }) => {
      setLoading(true);
      const user = getStoredUser();
      const activeQ = overrides?.q ?? searchQuery;
      const activeType = overrides?.listingType ?? listingTypeFilter;
      const activeCat = overrides?.category ?? category;
      const activeAvail = overrides?.availability ?? availabilityFilter;
      const activeMinQty = overrides?.minQty ?? minQty;
      const activeMaxPrice = overrides?.maxPrice ?? maxPrice;
      const activeUnit = overrides?.unit ?? unit;

      try {
        setLoadError(null);
        const items = await fetchListings({
          q: activeQ.trim() || undefined,
          listing_type: activeType,
          category: activeCat !== "all" ? activeCat : undefined,
          availability: activeAvail,
          min_qty: activeMinQty ? Number(activeMinQty) : undefined,
          max_price: activeMaxPrice ? Number(activeMaxPrice) : undefined,
          unit: activeUnit,
          lat: user?.latitude ?? undefined,
          lng: user?.longitude ?? undefined,
        });
        setListings(items);
      } catch (err) {
        setListings([]);
        setLoadError(
          err instanceof Error
            ? err.message
            : "Unable to reach KisanSetu backend. If using free cloud hosting, wait ~30s for server wake-up and click Retry."
        );
      } finally {
        setLoading(false);
      }
    },
    [searchQuery, listingTypeFilter, category, availabilityFilter, minQty, maxPrice, unit]
  );

  useEffect(() => {
    const u = getStoredUser();
    setCurrentUserId(u?.id || null);
    setCurrentUserName(u?.name || null);
    void loadListings();
  }, [listingTypeFilter, category, availabilityFilter, unit, loadListings]);

  const handleQuickChat = async (listingId: string) => {
    if (!getStoredToken()) {
      router.push("/auth");
      return;
    }
    setChattingId(listingId);
    setChatError(null);
    try {
      const chat = await getOrCreateChat(listingId);
      router.push(`/chat/${chat.chat_id}`);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setChattingId(null);
    }
  };

  const categories = [
    { id: "all", label: t("allCategories") },
    { id: "vegetables", label: t("catVegetables") },
    { id: "grains", label: t("catGrains") },
    { id: "fruits", label: t("catFruits") },
    { id: "spices", label: t("catSpices") },
    { id: "pulses", label: t("catPulses") },
  ];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadListings();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-kisan-900">{t("buyTitle")}</h1>
          {currentUserName && (
            <p className="mt-0.5 text-xs text-gray-600">
              Logged in as <strong className="text-kisan-800">{currentUserName}</strong> •{" "}
              <Link href="/auth" className="font-bold text-kisan-700 underline">
                Switch Buyer/Seller Account
              </Link>
            </p>
          )}
        </div>
        <Link
          href="/pool/new"
          className="inline-flex items-center gap-2 rounded-2xl bg-indigo-700 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-800"
        >
          <Layers className="h-4 w-4" />
          Need Bulk Supply? Create Smart Pool Request →
        </Link>

        {/* Global Kg / Quintal Toggle */}
        <div
          className="inline-flex rounded-xl border border-kisan-300 bg-white p-1 shadow-sm"
          role="group"
          aria-label={t("unitLabel")}
        >
          <button
            type="button"
            onClick={() => setUnit("kg")}
            data-testid="unit-toggle-kg"
            className={`min-h-10 rounded-lg px-3.5 text-xs font-bold transition ${
              unit === "kg" ? "bg-kisan-600 text-white" : "text-gray-700"
            }`}
          >
            {t("unitKg")}
          </button>
          <button
            type="button"
            onClick={() => setUnit("quintal")}
            data-testid="unit-toggle-quintal"
            className={`min-h-10 rounded-lg px-3.5 text-xs font-bold transition ${
              unit === "quintal" ? "bg-kisan-600 text-white" : "text-gray-700"
            }`}
          >
            {t("unitQuintal")}
          </button>
        </div>
      </div>

      {/* Search Bar + Mic + Requirement Filter Trigger */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex flex-col gap-2.5 rounded-2xl border border-kisan-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center"
      >
        <div className="relative flex flex-1 items-center">
          <Search className="pointer-events-none absolute left-3.5 h-5 w-5 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("searchPlaceholder")}
            data-testid="buy-search-input"
            className="min-h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-3 text-sm focus:border-kisan-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <VoiceMicButton
            onTranscript={(spoken) => {
              setSearchQuery(spoken);
              void loadListings({ q: spoken });
            }}
          />
          <button
            type="button"
            onClick={() => setPopupOpen(true)}
            data-testid="open-requirement-popup"
            className="inline-flex min-h-12 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-sm font-bold text-amber-900 hover:bg-amber-100"
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>{t("setRequirement")}</span>
          </button>
          <button
            type="submit"
            data-testid="buy-search-submit"
            className="min-h-12 rounded-xl bg-kisan-600 px-5 text-sm font-bold text-white hover:bg-kisan-700"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Buy vs Sell Market Tabs + Category Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "all", label: t("allCategories") },
            { id: "sell", label: t("listingTypeSell") },
            { id: "buy", label: t("listingTypeBuy") },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setListingTypeFilter(tab.id)}
            data-testid={`market-type-${tab.id}`}
            className={`min-h-10 rounded-xl px-3.5 text-xs font-extrabold transition ${
              listingTypeFilter === tab.id
                ? "bg-amber-600 text-white shadow-sm"
                : "border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Category & Availability Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`min-h-11 shrink-0 rounded-full px-4 text-xs font-bold transition ${
                category === cat.id
                  ? "bg-kisan-700 text-white shadow"
                  : "border border-kisan-200 bg-white text-gray-700 hover:bg-kisan-50"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex gap-1.5">
          {(
            [
              { id: "all", label: "All Pickup Dates" },
              { id: "available_now", label: "Available Now" },
              { id: "upcoming", label: "Upcoming Harvest" },
            ] as const
          ).map((av) => (
            <button
              key={av.id}
              type="button"
              onClick={() => setAvailabilityFilter(av.id)}
              data-testid={`availability-${av.id}`}
              className={`min-h-9 rounded-xl px-3 text-[11px] font-extrabold transition ${
                availabilityFilter === av.id
                  ? "bg-emerald-700 text-white shadow-xs"
                  : "border border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100"
              }`}
            >
              {av.label}
            </button>
          ))}
        </div>
      </div>

      {chatError && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {chatError}
        </div>
      )}
      {reportMsg && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-900">
          {reportMsg}
        </div>
      )}

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadListings()}
            className="rounded-xl bg-amber-700 px-3 py-1.5 font-bold text-white hover:bg-amber-800"
          >
            Retry
          </button>
        </div>
      )}

      {/* Listings Grid */}
      {loading ? (
        <div className="flex min-h-48 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-kisan-600" />
        </div>
      ) : listings.length === 0 ? (
        <div className="rounded-3xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-600">
          {t("noListingsFound")}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((item) => {
            const dispQty = fromKg(item.quantity_kg, unit);
            const dispPrice = formatPriceByUnit(item.price_per_kg, unit);
            const unitText = unit === "quintal" ? t("unitQuintal") : t("unitKg");
            const unitSuffix = unit === "quintal" ? t("perQuintal") : t("perKg");
            const photo = item.photos?.[0]
              ? resolveMediaUrl(item.photos[0])
              : resolveMediaUrl("/media/crops/tomato.jpg");

            const cardSpeech = `${item.crop_name}. ${t("availableQty")} ${dispQty} ${unitText}. ${
              item.price_per_kg
            } ${t("perKg")}. ${item.seller.name}, ${item.seller.district}. ${
              item.seller.is_aadhaar_verified ? t("aadhaarVerified") : t("notVerified")
            }. ${t("farmerEarnsMore")} ${item.farmer_gain_pct}%.`;

            return (
              <article
                key={item.id}
                data-testid={`listing-card-${item.id}`}
                className="flex flex-col overflow-hidden rounded-3xl border border-kisan-200 bg-white shadow-sm transition hover:shadow-md"
              >
                <div className="relative h-44 w-full bg-kisan-50">
                  <img
                    src={photo}
                    alt={item.crop_name}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-kisan-900 shadow">
                    {item.listing_type === "buy" ? t("navBuy") : t("navSell")} • {item.quality_grade}
                  </span>
                  <span
                    className={`absolute bottom-2.5 left-3 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shadow ${
                      item.availability_status === "upcoming"
                        ? "bg-amber-400 text-amber-950"
                        : "bg-emerald-600 text-white"
                    }`}
                  >
                    {item.availability_status === "upcoming"
                      ? `Pickup from ${item.available_from} (${item.days_until_available}d)`
                      : "Available Now • Pickup Ready"}
                  </span>
                  {item.distance_km !== null && (
                    <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
                      <MapPin className="h-3 w-3" />
                      {item.distance_km} {t("distanceAway")}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-extrabold text-gray-900">
                        {item.crop_name}
                      </h2>
                      <p className="text-xs font-medium text-gray-500">
                        {t("availableQty")}:{" "}
                        <strong className="text-gray-800">
                          {dispQty} {unitText}
                        </strong>{" "}
                        • {t("minOrder")}: {fromKg(item.min_order_kg, unit)} {unitText}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xl font-black text-kisan-700">
                        ₹{dispPrice}
                        <span className="text-xs font-semibold">{unitSuffix}</span>
                      </p>
                      <p className="text-[11px] text-gray-500">
                        ₹{item.price_per_kg}
                        {t("perKg")} • ₹{item.price_per_quintal}
                        {t("perQuintal")}
                      </p>
                      {item.landed_est_per_quintal && (
                        <p className="mt-1 inline-block rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-extrabold text-emerald-800">
                          पहुँच कीमत ₹{item.landed_est_per_quintal}/क्विंटल
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Seller Trust Snippet */}
                  <div className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-gray-900">{item.seller.name}</p>
                      <p className="truncate text-[11px] text-gray-500">
                        {item.seller.district}, {item.seller.state}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded-full bg-kisan-100 px-2 py-0.5 text-[10px] font-extrabold text-kisan-900">
                        T-Score {item.seller.seller_trust_score ?? item.seller.trust_score}
                      </span>
                      <span className="inline-flex items-center gap-0.5 font-bold text-amber-700">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                        {item.seller.avg_rating.toFixed(1)}
                      </span>
                      {item.seller.is_aadhaar_verified ? (
                        <ShieldCheck className="h-4 w-4 text-kisan-600" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-500" />
                      )}
                    </div>
                  </div>

                  {/* Transparent Price Proof Bar */}
                  <PriceProofBar
                    middlemanPerKg={item.middleman_est_price_per_kg}
                    mandiPerKg={item.mandi_ref_price_per_kg}
                    directPerKg={item.price_per_kg}
                    farmerGainPct={item.farmer_gain_pct}
                    buyerSavingsPct={item.buyer_savings_pct}
                    unit={unit}
                    compact
                  />

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                    <ReadAloudButton text={cardSpeech} compact />
                    {currentUserId !== item.seller.id ? (
                      <button
                        type="button"
                        disabled={chattingId === item.id}
                        onClick={() => void handleQuickChat(item.id)}
                        data-testid={`quick-chat-${item.id}`}
                        className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-kisan-600 bg-kisan-50 px-3 text-xs font-extrabold text-kisan-800 hover:bg-kisan-100 disabled:opacity-60"
                      >
                        {chattingId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageSquare className="h-3.5 w-3.5" />
                        )}
                        <span>{t("chatNow")}</span>
                      </button>
                    ) : (
                      <Link
                        href="/chats"
                        className="inline-flex min-h-10 items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Your Crop • Chats</span>
                      </Link>
                    )}
                    <Link
                      href={`/listings/${item.id}`}
                      data-testid={`view-listing-${item.id}`}
                      className="flex min-h-10 flex-1 items-center justify-center rounded-xl bg-kisan-600 px-3 text-xs font-bold text-white hover:bg-kisan-700"
                    >
                      {t("viewDetails")} →
                    </Link>
                    {currentUserId && currentUserId !== item.seller.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await reportListing(item.id, "Suspected fake or misleading price/photo");
                            setReportMsg("🚩 लिस्टिंग एडमिन जाँच के लिए रिपोर्ट कर दी गई है।");
                          } catch (err) {
                            setChatError(err instanceof Error ? err.message : "Report failed");
                          }
                        }}
                        className="inline-flex min-h-10 items-center rounded-xl border border-red-200 bg-red-50 px-2.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                        title="Report fake listing"
                      >
                        🚩 रिपोर्ट
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Requirement Filter Popup */}
      {popupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="requirement-popup"
        >
          <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between border-b pb-3">
              <h2 className="text-lg font-extrabold text-gray-900">
                {t("requirementTitle")}
              </h2>
              <button
                type="button"
                onClick={() => setPopupOpen(false)}
                className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-bold text-gray-700">
                  1. {t("whatToBuy")}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("searchPlaceholder")}
                    className="min-h-12 flex-1 rounded-xl border border-gray-300 px-3 text-sm"
                  />
                  <VoiceMicButton size="sm" onTranscript={(txt) => setSearchQuery(txt)} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-gray-700">
                    2. {t("howMuchQty")}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={minQty}
                    onChange={(e) => setMinQty(e.target.value)}
                    placeholder="e.g. 50"
                    data-testid="popup-min-qty"
                    className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-gray-700">
                    3. {t("unitLabel")}
                  </label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as UnitType)}
                    data-testid="popup-unit"
                    className="min-h-12 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm font-semibold"
                  >
                    <option value="kg">{t("unitKg")}</option>
                    <option value="quintal">{t("unitQuintal")}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-gray-700">
                  4. {t("maxPriceLabel")} (₹ {unit === "quintal" ? t("perQuintal") : t("perKg")})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="e.g. 30"
                  data-testid="popup-max-price"
                  className="min-h-12 w-full rounded-xl border border-gray-300 px-3 text-sm"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setMinQty("");
                    setMaxPrice("");
                    setCategory("all");
                    setPopupOpen(false);
                    void loadListings({
                      q: "",
                      minQty: "",
                      maxPrice: "",
                      category: "all",
                    });
                  }}
                  className="min-h-12 flex-1 rounded-xl border border-gray-300 font-bold text-gray-700"
                >
                  {t("resetFilters")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPopupOpen(false);
                    void loadListings();
                  }}
                  data-testid="popup-apply-btn"
                  className="min-h-12 flex-1 rounded-xl bg-kisan-600 font-bold text-white hover:bg-kisan-700"
                >
                  {t("applyFilters")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

