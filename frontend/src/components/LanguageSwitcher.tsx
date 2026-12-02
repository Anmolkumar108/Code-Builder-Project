"use client";

import React from "react";
import { Globe } from "lucide-react";
import { SUPPORTED_LANGUAGES } from "@/i18n/languages";
import { useAppLanguage } from "@/i18n/LanguageContext";
import type { LanguageCode } from "@/lib/types";

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage } = useAppLanguage();

  return (
    <label className="inline-flex items-center gap-1.5 rounded-xl border border-kisan-200 bg-white px-2.5 py-1.5 text-sm font-medium text-kisan-900 shadow-sm focus-within:ring-2 focus-within:ring-kisan-500">
      <Globe className="h-4 w-4 shrink-0 text-kisan-600" aria-hidden="true" />
      <select
        aria-label="Language"
        data-testid="language-switcher"
        value={language}
        onChange={(e) => void setLanguage(e.target.value as LanguageCode)}
        className={`bg-transparent font-medium text-kisan-900 outline-none ${
          compact ? "max-w-[105px] text-xs" : "text-sm"
        }`}
      >
        {SUPPORTED_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeName} ({lang.name})
          </option>
        ))}
      </select>
    </label>
  );
}

