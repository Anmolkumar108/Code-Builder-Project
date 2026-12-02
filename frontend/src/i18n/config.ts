import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { EN_TRANSLATIONS, HI_TRANSLATIONS } from "./translations_en_hi";
import {
  BN_TRANSLATIONS,
  GU_TRANSLATIONS,
  MR_TRANSLATIONS,
  TA_TRANSLATIONS,
  TE_TRANSLATIONS,
} from "./translations_indian_1";
import {
  KN_TRANSLATIONS,
  ML_TRANSLATIONS,
  OR_TRANSLATIONS,
  PA_TRANSLATIONS,
  UR_TRANSLATIONS,
} from "./translations_indian_2";

export const resources = {
  en: { translation: EN_TRANSLATIONS },
  hi: { translation: HI_TRANSLATIONS },
  bn: { translation: BN_TRANSLATIONS },
  mr: { translation: MR_TRANSLATIONS },
  te: { translation: TE_TRANSLATIONS },
  ta: { translation: TA_TRANSLATIONS },
  gu: { translation: GU_TRANSLATIONS },
  pa: { translation: PA_TRANSLATIONS },
  kn: { translation: KN_TRANSLATIONS },
  ml: { translation: ML_TRANSLATIONS },
  or: { translation: OR_TRANSLATIONS },
  ur: { translation: UR_TRANSLATIONS },
};

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: "en",
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;

