import { createInstance } from "i18next";
import de from "./locales/de.json";
import en from "./locales/en.json";
import es from "./locales/es.json";

const resources = { en, de, es };
export type DisplayLanguage = keyof typeof resources;

export function createAppI18n(language: DisplayLanguage) {
  // Both entry points have the same bundled catalogs before React renders.
  // i18next can mutate its store, so each request owns its copy.
  const instance = createInstance();
  void instance.init({
    initAsync: false,
    resources: structuredClone(resources),
    lng: language,
    fallbackLng: "en",
    ns: Object.keys(en),
    defaultNS: "common",
    returnEmptyString: false,
    interpolation: { escapeValue: false },
  });
  return instance;
}
