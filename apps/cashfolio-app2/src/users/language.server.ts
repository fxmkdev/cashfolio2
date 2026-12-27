import { displayLanguages } from "../shared/users/display-language";
import type { DisplayLanguage } from "../i18n";
import { parseAcceptLanguageHeader } from "../user-locale";

export function enabledLanguages(): DisplayLanguage[] {
  const configured = process.env.ENABLED_UI_LANGUAGES?.split(",").map((code) =>
    code.trim(),
  );
  return displayLanguages.filter(
    (language) => language === "en" || configured?.includes(language),
  );
}

// A temporary rollback must not pin new users to English after launch.
export function signupLanguage() {
  return process.env.USE_BROWSER_LANGUAGE_ON_SIGNUP === "true" ? null : "en";
}

export function resolveDisplayLanguage(
  preference: string | null,
  acceptLanguage: string | null,
  enabled = enabledLanguages(),
): DisplayLanguage {
  if (preference !== null) {
    return enabled.find((code) => code === preference) ?? "en";
  }
  for (const locale of parseAcceptLanguageHeader(acceptLanguage)) {
    const language = locale.split("-")[0]?.toLowerCase();
    const match = enabled.find((code) => code === language);
    if (match) return match;
  }
  return "en";
}
