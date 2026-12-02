"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { I18nextProvider, useTranslation as useReactI18nextTranslation } from "react-i18next";
import i18n from "./config";
import { getLanguageMeta, SUPPORTED_LANGUAGES } from "./languages";
import { getStoredToken, getStoredUser, saveAuthSession, updateMyLanguage } from "@/lib/api";
import type { LanguageCode } from "@/lib/types";

const LANG_STORAGE_KEY = "kisansetu_lang";

interface LanguageContextValue {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  speechLocale: string;
  isRtl: boolean;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: async () => {},
  speechLocale: "en-IN",
  isRtl: false,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>("en");

  useEffect(() => {
    const stored =
      typeof window !== "undefined"
        ? (window.localStorage.getItem(LANG_STORAGE_KEY) as LanguageCode | null)
        : null;
    const userLang = getStoredUser()?.preferred_language as LanguageCode | undefined;
    const initial =
      (stored && SUPPORTED_LANGUAGES.some((l) => l.code === stored) ? stored : null) ||
      (userLang && SUPPORTED_LANGUAGES.some((l) => l.code === userLang) ? userLang : null) ||
      "en";
    setLanguageState(initial);
    i18n.changeLanguage(initial);
  }, []);

  const setLanguage = useCallback(async (nextLang: LanguageCode) => {
    setLanguageState(nextLang);
    await i18n.changeLanguage(nextLang);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANG_STORAGE_KEY, nextLang);
    }
    const token = getStoredToken();
    const user = getStoredUser();
    if (token && user) {
      try {
        await updateMyLanguage(nextLang);
        saveAuthSession(token, { ...user, preferred_language: nextLang });
      } catch {
        // Keep local language switch responsive even if backend sync fails offline
      }
    }
  }, []);

  const meta = getLanguageMeta(language);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = language;
      document.documentElement.dir = meta.rtl ? "rtl" : "ltr";
    }
  }, [language, meta.rtl]);

  return (
    <I18nextProvider i18n={i18n}>
      <LanguageContext.Provider
        value={{
          language,
          setLanguage,
          speechLocale: meta.speechLocale,
          isRtl: Boolean(meta.rtl),
        }}
      >
        {children}
      </LanguageContext.Provider>
    </I18nextProvider>
  );
}

export function useAppLanguage() {
  return useContext(LanguageContext);
}

export function useT() {
  const { t } = useReactI18nextTranslation();
  return { t };
}

