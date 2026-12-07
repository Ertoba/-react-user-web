import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { english } from "./en";
import { georgian } from "./ka";
import { russian } from "./ru";

// SSR and the browser's FIRST render must use the same language. Reading
// localStorage during module initialization produced ka/en hydration failures
// (and made payment actions inaccessible behind Next's recovery overlay).
// Restore the user's preference only after React has hydrated the document.
const HYDRATION_LANGUAGE = "ka";

export const restoreSavedLanguage = () => {
  if (typeof window === "undefined") return;
  let language = HYDRATION_LANGUAGE;
  try {
    const savedLanguage = JSON.parse(window.localStorage.getItem("language-setting"));
    if (["ka", "ru", "en"].includes(savedLanguage)) language = savedLanguage;
  } catch { /* invalid or unavailable browser storage */ }
  return i18n.changeLanguage(language);
};

// the translations
// (tip move them in a JSON file and import them,
// or even better, manage them separated from your code: https://react.i18next.com/guides/multiple-translation-files)
const resources = {
  en: {
    translation: english,
  },
  ka: {
    translation: georgian,
  },
  ru: {
    translation: russian,
  },
};

i18n
  .use(initReactI18next) // passes i18n down to react-i18next
  .init({
    resources,
    lng: HYDRATION_LANGUAGE,
    fallbackLng: "en",
    keySeparator: false,
    interpolation: {
      escapeValue: false, // react already safes from xss
    },
  });

export default i18n;
