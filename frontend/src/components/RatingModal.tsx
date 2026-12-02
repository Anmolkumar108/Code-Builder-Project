"use client";

import React, { useState } from "react";
import { Star, X, Loader2 } from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import { submitRating } from "@/lib/api";
import type { RatingCreateResponse } from "@/lib/types";

interface RatingModalProps {
  dealId: string;
  sellerName: string;
  isOpen: boolean;
  onClose: () => void;
  onSubmitted: (res: RatingCreateResponse) => void;
}

export function RatingModal({
  dealId,
  sellerName,
  isOpen,
  onClose,
  onSubmitted,
}: RatingModalProps) {
  const { t } = useT();
  const [stars, setStars] = useState(5);
  const [reviewText, setReviewText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await submitRating({
        deal_id: dealId,
        stars,
        review_text: reviewText.trim() || undefined,
      });
      onSubmitted(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      data-testid="rating-modal"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between border-b pb-3">
          <div>
            <h2 className="text-lg font-bold text-gray-900">{t("ratingTitle")}</h2>
            <p className="text-xs text-gray-600">{sellerName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-gray-500 hover:bg-gray-100"
            aria-label={t("close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-sm text-gray-600">{t("ratingSubtitle")}</p>

        {error && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mb-4">
          <label className="mb-2 block text-sm font-semibold text-gray-800">
            {t("starsLabel")}
          </label>
          <div className="flex items-center gap-2">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setStars(value)}
                data-testid={`star-${value}`}
                className="rounded-xl p-2 transition hover:bg-amber-50"
              >
                <Star
                  className={`h-8 w-8 ${
                    value <= stars
                      ? "fill-amber-400 text-amber-500"
                      : "text-gray-300"
                  }`}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4">
          <textarea
            rows={3}
            value={reviewText}
            onChange={(e) => setReviewText(e.target.value)}
            placeholder={t("reviewPlaceholder")}
            className="w-full rounded-xl border border-gray-300 p-3 text-sm focus:border-kisan-500 focus:outline-none focus:ring-2 focus:ring-kisan-500/30"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 flex-1 rounded-xl border border-gray-300 font-semibold text-gray-700 hover:bg-gray-50"
          >
            {t("cancel")}
          </button>
          <button
            type="submit"
            disabled={loading}
            data-testid="submit-rating-btn"
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-kisan-600 font-bold text-white hover:bg-kisan-700 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{t("submitRating")}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

