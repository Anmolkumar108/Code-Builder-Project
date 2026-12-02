"use client";

import React from "react";
import { TrendingUp, ShieldCheck } from "lucide-react";
import { useT } from "@/i18n/LanguageContext";
import { formatPriceByUnit } from "@/lib/units";
import type { UnitType } from "@/lib/types";

interface PriceProofBarProps {
  middlemanPerKg: number;
  mandiPerKg: number;
  directPerKg: number;
  farmerGainPct: number;
  buyerSavingsPct: number;
  unit?: UnitType;
  compact?: boolean;
}

export function PriceProofBar({
  middlemanPerKg,
  mandiPerKg,
  directPerKg,
  farmerGainPct,
  buyerSavingsPct,
  unit = "kg",
  compact = false,
}: PriceProofBarProps) {
  const { t } = useT();
  const unitSuffix = unit === "quintal" ? t("perQuintal") : t("perKg");

  const middlemanDisp = formatPriceByUnit(middlemanPerKg, unit);
  const mandiDisp = formatPriceByUnit(mandiPerKg, unit);
  const directDisp = formatPriceByUnit(directPerKg, unit);
  const maxVal = Math.max(middlemanDisp, mandiDisp, directDisp, 1);

  return (
    <div
      data-testid="price-proof-bar"
      className={`rounded-xl border border-kisan-200 bg-kisan-50/80 ${
        compact ? "p-2.5" : "p-3.5"
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-kisan-900">
          <ShieldCheck className="h-4 w-4 text-kisan-600" />
          {t("priceProofTitle")}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-kisan-600 px-2 py-0.5 text-[11px] font-bold text-white">
          <TrendingUp className="h-3 w-3" />
          {t("farmerEarnsMore")} {farmerGainPct > 0 ? `+${farmerGainPct}%` : `${farmerGainPct}%`}
        </span>
      </div>

      <div className="space-y-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-gray-600">{t("middlemanPrice")}</span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-200">
            <div
              className="h-full rounded-full bg-red-400"
              style={{ width: `${Math.min(100, Math.round((middlemanDisp / maxVal) * 100))}%` }}
            />
          </div>
          <span className="w-20 text-right font-semibold text-red-700">
            ₹{middlemanDisp}
            {unitSuffix}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-gray-600">{t("govtMandiPrice")}</span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-200">
            <div
              className="h-full rounded-full bg-amber-400"
              style={{ width: `${Math.min(100, Math.round((mandiDisp / maxVal) * 100))}%` }}
            />
          </div>
          <span className="w-20 text-right font-semibold text-amber-800">
            ₹{mandiDisp}
            {unitSuffix}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="w-24 shrink-0 font-bold text-kisan-900">{t("directDealPrice")}</span>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-gray-200">
            <div
              className="h-full rounded-full bg-kisan-600"
              style={{ width: `${Math.min(100, Math.round((directDisp / maxVal) * 100))}%` }}
            />
          </div>
          <span className="w-20 text-right font-bold text-kisan-800">
            ₹{directDisp}
            {unitSuffix}
          </span>
        </div>
      </div>

      {!compact && (
        <div className="mt-2 flex flex-wrap justify-between gap-2 border-t border-kisan-200/70 pt-2 text-[11px] text-kisan-800">
          <span>
            ✅ {t("farmerEarnsMore")}: <strong>+{farmerGainPct}%</strong> {t("vsMiddleman")}
          </span>
          <span>
            🛒 {t("buyerSaves")}: <strong>{buyerSavingsPct}%</strong> {t("vsRetail")}
          </span>
        </div>
      )}
    </div>
  );
}

