"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  Star,
  MapPin,
  MessageSquare,
  Calendar,
  Package,
  Lock,
  Loader2,
} from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  fetchListingDetail,
  fetchUserPublicProfile,
  getOrCreateChat,
  getStoredToken,
  getStoredUser,
  resolveMediaUrl,
} from "@/lib/api";
import { formatPriceByUnit, fromKg } from "@/lib/units";
import type { ListingOut, UnitType, UserPublicProfileResponse } from "@/lib/types";
import { PriceProofBar } from "@/components/PriceProofBar";
import { ReadAloudButton } from "@/components/ReadAloudButton";

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useT();

  const [listing, setListing] = useState<ListingOut | null>(null);
  const [sellerProfile, setSellerProfile] = useState<UserPublicProfileResponse | null>(null);
  const [activePhoto, setActivePhoto] = useState(0);
  const [unit, setUnit] = useState<UnitType>("kg");
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    const me = getStoredUser();
    setLoading(true);
    fetchListingDetail(id, me?.latitude ?? undefined, me?.longitude ?? undefined)
      .then((item) => {
        setListing(item);
        if (item.display_unit === "quintal") setUnit("quintal");
        return fetchUserPublicProfile(item.seller.id);
      })
      .then((prof) => setSellerProfile(prof))
      .catch((err) => setError(err instanceof Error ? err.message : t("errorGeneric")))
      .finally(() => setLoading(false));
  }, [id, t]);

  const handleConnectChat = async () => {
    if (!listing) return;
    if (!getStoredToken()) {
      router.push("/auth");
      return;
    }
    setConnecting(true);
    setError(null);
    try {
      const chat = await getOrCreateChat(listing.id);
      router.push(`/chat/${chat.chat_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setConnecting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-kisan-600" />
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center">
        <p className="text-sm text-red-600">{error || t("errorGeneric")}</p>
        <Link href="/buy" className="mt-4 inline-block text-sm font-bold text-kisan-700">
          ← {t("backToMarket")}
        </Link>
      </div>
    );
  }

  const photos =
    listing.photos.length > 0
      ? listing.photos.map((p) => resolveMediaUrl(p))
      : [resolveMediaUrl("/media/tomato.svg")];

  const dispQty = fromKg(listing.quantity_kg, unit);
  const dispMin = fromKg(listing.min_order_kg, unit);
  const dispPrice = formatPriceByUnit(listing.price_per_kg, unit);
  const unitText = unit === "quintal" ? t("unitQuintal") : t("unitKg");
  const unitSuffix = unit === "quintal" ? t("perQuintal") : t("perKg");

  const me = getStoredUser();
  const isOwnListing = me?.id === listing.seller.id;

  const detailSpeech = `${listing.crop_name}. ${dispQty} ${unitText}. ₹${dispPrice} ${unitSuffix}. ${
    listing.seller.name
  }, ${listing.seller.district}. ${
    listing.seller.is_aadhaar_verified ? t("aadhaarVerified") : t("notVerified")
  }. ${t("trustScore")} ${listing.seller.trust_score}.`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/buy"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-kisan-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t("backToMarket")}</span>
        </Link>

        <div className="inline-flex rounded-xl border border-kisan-300 bg-white p-1">
          <button
            type="button"
            onClick={() => setUnit("kg")}
            className={`min-h-9 rounded-lg px-3 text-xs font-bold ${
              unit === "kg" ? "bg-kisan-600 text-white" : "text-gray-700"
            }`}
          >
            {t("unitKg")}
          </button>
          <button
            type="button"
            onClick={() => setUnit("quintal")}
            className={`min-h-9 rounded-lg px-3 text-xs font-bold ${
              unit === "quintal" ? "bg-kisan-600 text-white" : "text-gray-700"
            }`}
          >
            {t("unitQuintal")}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Left: Photos & Crop Details */}
        <div className="space-y-4 lg:col-span-2">
          <div className="overflow-hidden rounded-3xl border border-kisan-200 bg-white shadow-sm">
            <div className="relative h-64 w-full bg-kisan-50 sm:h-80">
              <img
                src={photos[activePhoto] || photos[0]}
                alt={listing.crop_name}
                className="h-full w-full object-cover"
              />
              {listing.distance_km !== null && (
                <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/75 px-3 py-1 text-xs font-semibold text-white">
                  <MapPin className="h-3.5 w-3.5" />
                  {listing.distance_km} {t("distanceAway")}
                </span>
              )}
            </div>

            {photos.length > 1 && (
              <div className="flex gap-2 overflow-x-auto border-t p-3">
                {photos.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActivePhoto(idx)}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 ${
                      activePhoto === idx ? "border-kisan-600" : "border-transparent"
                    }`}
                  >
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="rounded-full bg-kisan-100 px-3 py-1 text-xs font-bold text-kisan-800">
                    {listing.quality_grade} • {listing.category}
                  </span>
                  <h1 className="mt-2 text-2xl font-extrabold text-gray-900">
                    {listing.crop_name}
                  </h1>
                </div>
                <div className="text-right">
                  <p className="text-3xl font-black text-kisan-700">
                    ₹{dispPrice}
                    <span className="text-sm font-bold">{unitSuffix}</span>
                  </p>
                  <p className="text-xs text-gray-500">
                    ₹{listing.price_per_kg}
                    {t("perKg")} • ₹{listing.price_per_quintal}
                    {t("perQuintal")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-gray-50 p-3">
                  <p className="flex items-center gap-1 text-xs text-gray-500">
                    <Package className="h-3.5 w-3.5" />
                    {t("capacityStock")}
                  </p>
                  <p className="mt-1 text-base font-extrabold text-gray-900">
                    {dispQty} {unitText}
                  </p>
                </div>
                <div className="rounded-2xl bg-gray-50 p-3">
                  <p className="text-xs text-gray-500">{t("minOrder")}</p>
                  <p className="mt-1 text-base font-extrabold text-gray-900">
                    {dispMin} {unitText}
                  </p>
                </div>
                <div className="rounded-2xl bg-gray-50 p-3">
                  <p className="flex items-center gap-1 text-xs text-gray-500">
                    <Calendar className="h-3.5 w-3.5" />
                    Pickup Availability
                  </p>
                  <p
                    className={`mt-1 text-sm font-extrabold ${
                      listing.availability_status === "upcoming"
                        ? "text-amber-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {listing.availability_status === "upcoming"
                      ? `From ${listing.available_from} (${listing.days_until_available}d)`
                      : "Available Now"}
                  </p>
                  <p className="text-[11px] text-gray-500">
                    Harvest: {listing.harvest_date || listing.available_from || "—"}
                  </p>
                </div>
              </div>

              {listing.description && (
                <p className="rounded-2xl bg-kisan-50/50 p-3.5 text-sm text-gray-700">
                  {listing.description}
                </p>
              )}

              <PriceProofBar
                middlemanPerKg={listing.middleman_est_price_per_kg}
                mandiPerKg={listing.mandi_ref_price_per_kg}
                directPerKg={listing.price_per_kg}
                farmerGainPct={listing.farmer_gain_pct}
                buyerSavingsPct={listing.buyer_savings_pct}
                unit={unit}
              />

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <ReadAloudButton text={detailSpeech} />
                {isOwnListing ? (
                  <div className="flex flex-1 flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
                    <span>{t("yourListingNote")}</span>
                    <Link href="/buy" className="font-extrabold text-kisan-700 underline">
                      {t("navBuy")} →
                    </Link>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleConnectChat()}
                    data-testid="connect-chat-btn"
                    className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-kisan-600 px-5 font-bold text-white shadow-md hover:bg-kisan-700 disabled:opacity-60"
                  >
                    {connecting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MessageSquare className="h-5 w-5" />
                    )}
                    <span>{t("connectAndChat")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Seller Public Trust Profile */}
        <aside className="space-y-4">
          <div
            data-testid="seller-trust-profile"
            className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm"
          >
            <p className="mb-3 text-xs font-bold uppercase tracking-wide text-kisan-700">
              {t("sellerTrustProfile")}
            </p>

            <div className="flex items-center gap-3">
              {listing.seller.photo_url ? (
                <img
                  src={resolveMediaUrl(listing.seller.photo_url)}
                  alt={listing.seller.name}
                  className="h-14 w-14 rounded-2xl border object-cover"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-kisan-600 text-xl font-black text-white">
                  {listing.seller.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <Link
                  href={`/users/${listing.seller.id}`}
                  className="text-lg font-extrabold text-gray-900 hover:underline"
                >
                  {listing.seller.name}
                </Link>
                <p className="flex items-center gap-1 text-xs text-gray-600">
                  <MapPin className="h-3.5 w-3.5 text-kisan-600" />
                  {listing.seller.district}, {listing.seller.state}
                </p>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {listing.seller.is_aadhaar_verified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-kisan-100 px-3 py-1 text-xs font-bold text-kisan-800">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t("aadhaarVerified")} ✅
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {t("notVerified")} ⚠️
                </span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 text-center">
              <div className="rounded-2xl bg-kisan-50 p-3">
                <p className="text-[11px] font-semibold text-kisan-800">{t("trustScore")}</p>
                <p className="text-xl font-black text-kisan-900">
                  {listing.seller.trust_score}/100
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 p-3">
                <p className="text-[11px] font-semibold text-amber-800">{t("avgRating")}</p>
                <p className="flex items-center justify-center gap-1 text-xl font-black text-amber-900">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  {listing.seller.avg_rating.toFixed(1)}
                </p>
              </div>
              <div className="rounded-2xl bg-gray-50 p-3">
                <p className="text-[11px] text-gray-600">{t("totalSold")}</p>
                <p className="text-sm font-extrabold text-gray-900">
                  {listing.seller.total_sold_kg} kg
                </p>
              </div>
              <div className="rounded-2xl bg-gray-50 p-3">
                <p className="text-[11px] text-gray-600">{t("completedDeals")}</p>
                <p className="text-sm font-extrabold text-gray-900">
                  {listing.seller.total_deals}
                </p>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 rounded-xl bg-gray-50 p-2.5 text-[11px] text-gray-600">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-kisan-700" />
              <span>{t("privacyNoticePublic")}</span>
            </div>
          </div>

          {/* Past Sales Proof & Buyer Reviews */}
          {sellerProfile && (
            <div className="rounded-3xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-2.5 text-sm font-extrabold text-gray-900">
                {t("pastSalesProof")}
              </h2>
              {sellerProfile.past_deals_summary.length === 0 ? (
                <p className="text-xs text-gray-500">{t("noPastDeals")}</p>
              ) : (
                <div className="space-y-1.5">
                  {sellerProfile.past_deals_summary.slice(0, 4).map((d, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between rounded-xl bg-gray-50 px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-gray-800">{d.crop_name}</span>
                      <span className="text-kisan-800">
                        {d.qty_kg} kg @ ₹{d.price_per_kg}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <h2 className="mb-2 mt-4 text-sm font-extrabold text-gray-900">
                {t("buyerReviews")}
              </h2>
              {sellerProfile.reviews.length === 0 ? (
                <p className="text-xs text-gray-500">{t("noReviewsYet")}</p>
              ) : (
                <div className="space-y-2">
                  {sellerProfile.reviews.slice(0, 3).map((rev, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-amber-100 bg-amber-50/50 p-2.5 text-xs"
                    >
                      <div className="flex justify-between font-bold">
                        <span>{rev.buyer_name}</span>
                        <span className="text-amber-700">{"★".repeat(rev.stars)}</span>
                      </div>
                      {rev.review_text && (
                        <p className="mt-1 text-gray-700">{rev.review_text}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

