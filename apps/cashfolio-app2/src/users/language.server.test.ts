import { afterEach, expect, it, vi } from "vitest";
import { resolveUserLocaleFromAcceptLanguage } from "../user-locale";
import {
  enabledLanguages,
  resolveDisplayLanguage,
  signupLanguage,
} from "./language.server";

afterEach(() => {
  vi.unstubAllEnvs();
});

it.each([undefined, "", "fr", "de-CH"])(
  "defaults to English for configuration %s",
  (setting) => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", setting);
    expect(enabledLanguages()).toEqual(["en"]);
    expect(resolveDisplayLanguage("de", "de")).toBe("en");
    expect(resolveDisplayLanguage(null, "de")).toBe("en");
  },
);

it.each([
  ["de-DE", "de", "de-DE"],
  ["de-AT", "de", "de-AT"],
  ["de-CH", "de", "de-CH"],
  ["fr-CH, de;q=0.8", "de", "fr-CH"],
  ["en-CH;q=0.3, DE-at;q=0.8", "de", "de-AT"],
  ["fr-CH, de;q=0", "en", "fr-CH"],
  ["de-CH;Q=0, en-CH;q=0.8", "en", "en-CH"],
  ["en-CH, de", "en", "en-CH"],
  [null, "en", "en-US"],
])(
  "resolves the language and format independently for %s",
  (header, language, locale) => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en, de, de");
    expect(enabledLanguages()).toEqual(["en", "de"]);
    expect(resolveDisplayLanguage(null, header)).toBe(language);
    expect(resolveUserLocaleFromAcceptLanguage(header)).toBe(locale);
    expect(resolveDisplayLanguage("en", header)).toBe("en");
    expect(resolveDisplayLanguage("de", header)).toBe("de");
    expect(resolveDisplayLanguage("unknown", header)).toBe("en");
  },
);

it("restores both manual and automatic German after a rollback", () => {
  vi.stubEnv("USE_BROWSER_LANGUAGE_ON_SIGNUP", "true");
  vi.stubEnv("ENABLED_UI_LANGUAGES", "en");
  const choices = [signupLanguage(), "de", "en"];
  const resolve = () =>
    choices.map((choice) => resolveDisplayLanguage(choice, "de"));
  expect(resolve()).toEqual(["en", "en", "en"]);
  vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
  expect(resolve()).toEqual(["de", "de", "en"]);
});
