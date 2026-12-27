import type { DisplayLanguage } from "@/i18n";

export const languageNames = {
  en: "English",
  de: "Deutsch",
  es: "Español (Latinoamérica)",
} satisfies Record<DisplayLanguage, string>;

export function isDisplayLanguage(value: unknown): value is DisplayLanguage {
  return typeof value === "string" && Object.hasOwn(languageNames, value);
}

export const displayLanguages =
  Object.keys(languageNames).filter(isDisplayLanguage);
