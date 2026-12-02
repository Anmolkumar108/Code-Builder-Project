import type { LanguageCode } from "@/lib/types";

export interface LanguageMeta {
  code: LanguageCode;
  name: string;
  nativeName: string;
  speechLocale: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  { code: "en", name: "English", nativeName: "English", speechLocale: "en-IN" },
  { code: "hi", name: "Hindi", nativeName: "हिन्दी", speechLocale: "hi-IN" },
  { code: "bn", name: "Bengali", nativeName: "বাংলা", speechLocale: "bn-IN" },
  { code: "mr", name: "Marathi", nativeName: "मराठी", speechLocale: "mr-IN" },
  { code: "te", name: "Telugu", nativeName: "తెలుగు", speechLocale: "te-IN" },
  { code: "ta", name: "Tamil", nativeName: "தமிழ்", speechLocale: "ta-IN" },
  { code: "gu", name: "Gujarati", nativeName: "ગુજરાતી", speechLocale: "gu-IN" },
  { code: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", speechLocale: "pa-IN" },
  { code: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", speechLocale: "kn-IN" },
  { code: "ml", name: "Malayalam", nativeName: "മലയാളം", speechLocale: "ml-IN" },
  { code: "or", name: "Odia", nativeName: "ଓଡ଼ିଆ", speechLocale: "or-IN" },
  { code: "ur", name: "Urdu", nativeName: "اردو", speechLocale: "ur-IN", rtl: true },
];

export function getLanguageMeta(code: string): LanguageMeta {
  return (
    SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0]
  );
}

