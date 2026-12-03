"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ShieldCheck,
  AlertTriangle,
  Star,
  MapPin,
  Lock,
  Loader2,
  ArrowLeft,
} from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import {
  clearAuthSession,
  deleteMyAccountDpdp,
  fetchUserPublicProfile,
  getStoredUser,
  resolveMediaUrl,
  uploadBusinessProof,
} from "@/lib/api";
import { formatWeightBoth } from "@/lib/units";
import type { UserPublicProfileResponse } from "@/lib/types";
import { ReadAloudButton } from "@/components/ReadAloudButton";

export default function UserPublicProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useT();
  const [profile, setProfile] = useState<UserPublicProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dpdpMsg, setDpdpMsg] = useState<string | null>(null);
  const isOwner = Boolean(typeof window !== "undefined" && getStoredUser()?.id === id);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchUserPublicProfile(id)
      .then((res) => setProfile(res))
      .catch((err) => setError(err instanceof Error ? err.message : t("errorGeneric")))
      .finally(() => setLoading(false));
  }, [id, t]);

  if (loading) {
    return (
      <div className="flex min-h-60 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-kisan-600" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="rounded-3xl bg-white p-8 text-center">
        <p className="text-sm text-red-600">{error || t("errorGeneric")}</p>
        <Link href="/buy" className="mt-4 inline-block text-sm font-bold text-kisan-700">
          ← {t("backToMarket")}
        </Link>
      </div>
    );
  }

  const { user, recent_listings, past_deals_summary, reviews } = profile;

  return (
    <div className="space-y-5">
      <Link
        href="/buy"
        className="inline-flex items-center gap-1.5 text-sm font-bold text-kisan-800 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>{t("backToMarket")}</span>
      </Link>

      <section className="rounded-3xl border border-kisan-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            {user.photo_url ? (
              <img
                src={resolveMediaUrl(user.photo_url)}
                alt={user.name}
                className="h-16 w-16 rounded-2xl border object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-kisan-600 text-2xl font-black text-white">
                {user.name.charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-xl font-extrabold text-gray-900">{user.name}</h1>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-600">
                <MapPin className="h-3.5 w-3.5 text-kisan-600" />
                {user.district}, {user.state}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {user.is_aadhaar_verified ? (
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
                <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-900">
                  सत्यापन स्तर: {user.verification_tier || (user.is_aadhaar_verified ? "photo_kyc" : "phone")}
                </span>
                <span className="rounded-full bg-kisan-50 px-3 py-1 text-xs font-bold text-kisan-900">
                  व्यवहार विक्रेता T-Score: {user.seller_trust_score ?? user.trust_score}/100
                </span>
                <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-900">
                  खरीदार T-Score: {user.buyer_trust_score ?? user.trust_score}/100
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-900">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  {user.avg_rating.toFixed(1)} ({user.rating_count})
                </span>
              </div>
            </div>
          </div>

          <ReadAloudButton
            text={`${user.name}, ${user.district}. ${t("trustScore")} ${user.trust_score}. ${t(
              "totalSold"
            )} ${user.total_sold_kg} ${t("unitKg")}.`}
          />
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
          <Lock className="h-4 w-4 shrink-0 text-kisan-700" />
          <span>{t("privacyNoticePublic")}</span>
        </div>

        {dpdpMsg && (
          <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-xs font-bold text-emerald-800">
            {dpdpMsg}
          </div>
        )}

        {isOwner && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-gray-200 bg-gray-50 p-3 text-xs">
            <label className="cursor-pointer rounded-xl bg-kisan-700 px-3 py-2 font-bold text-white hover:bg-kisan-800">
              <span>📄 व्यवसाय / FPO प्रमाण अपलोड करें</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const r = await uploadBusinessProof(f);
                    setDpdpMsg(`✅ सत्यापन स्तर अपग्रेड: ${r.verification_tier} (T-Score ${r.trust_score})`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Upload failed");
                  }
                }}
              />
            </label>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm("क्या आप DPDP के तहत अपना खाता और निजी KYC डेटा हटाना चाहते हैं?")) return;
                try {
                  await deleteMyAccountDpdp();
                  clearAuthSession();
                  setDpdpMsg("आपका निजी KYC डेटा DPDP नियम के तहत हटा दिया गया है।");
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Delete failed");
                }
              }}
              className="rounded-xl border border-red-300 bg-red-50 px-3 py-2 font-bold text-red-700 hover:bg-red-100"
            >
              🗑️ खाता हटाएँ (DPDP Act)
            </button>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-kisan-50 p-3">
            <p className="text-xs text-gray-600">{t("totalSold")}</p>
            <p className="text-base font-extrabold text-kisan-900">
              {formatWeightBoth(user.total_sold_kg)}
            </p>
          </div>
          <div className="rounded-2xl bg-gray-50 p-3">
            <p className="text-xs text-gray-600">{t("completedDeals")}</p>
            <p className="text-base font-extrabold text-gray-900">{user.total_deals}</p>
          </div>
          <div className="rounded-2xl bg-amber-50 p-3">
            <p className="text-xs text-gray-600">{t("avgRating")}</p>
            <p className="text-base font-extrabold text-amber-900">
              ⭐ {user.avg_rating.toFixed(1)}
            </p>
          </div>
        </div>
      </section>

      {/* Past Deals & Reviews */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-3xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-base font-extrabold text-gray-900">{t("pastSalesProof")}</h2>
          {past_deals_summary.length === 0 ? (
            <p className="text-sm text-gray-500">{t("noPastDeals")}</p>
          ) : (
            <div className="space-y-2">
              {past_deals_summary.map((d, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-xl border border-gray-100 bg-gray-50 px-3 py-2 text-sm"
                >
                  <span className="font-bold text-gray-900">{d.crop_name}</span>
                  <span className="text-xs font-semibold text-kisan-800">
                    {d.qty_kg} kg @ ₹{d.price_per_kg}/kg
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-3xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-base font-extrabold text-gray-900">{t("buyerReviews")}</h2>
          {reviews.length === 0 ? (
            <p className="text-sm text-gray-500">{t("noReviewsYet")}</p>
          ) : (
            <div className="space-y-2.5">
              {reviews.map((rev, idx) => (
                <div key={idx} className="rounded-xl border border-amber-100 bg-amber-50/50 p-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-gray-900">{rev.buyer_name}</span>
                    <span className="text-amber-700">{"★".repeat(rev.stars)}</span>
                  </div>
                  {rev.review_text && (
                    <p className="mt-1 text-xs text-gray-700">{rev.review_text}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Active Listings */}
      {recent_listings.length > 0 && (
        <section className="rounded-3xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-base font-extrabold text-gray-900">{t("buyTitle")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {recent_listings.map((item) => (
              <Link
                key={item.id}
                href={`/listings/${item.id}`}
                className="flex items-center justify-between rounded-2xl border border-kisan-200 p-3 hover:bg-kisan-50"
              >
                <div>
                  <p className="font-bold text-gray-900">{item.crop_name}</p>
                  <p className="text-xs text-gray-600">
                    {item.quantity_kg} kg • ₹{item.price_per_kg}/kg
                  </p>
                </div>
                <span className="text-xs font-bold text-kisan-700">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

