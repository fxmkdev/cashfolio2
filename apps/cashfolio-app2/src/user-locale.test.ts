import { describe, expect, it } from "vitest";
import {
  DEFAULT_USER_LOCALE,
  formatUserLocaleSample,
  isSupportedUserLocale,
  normalizeUserLocaleInput,
  resolveSupportedUserLocale,
  resolveUserLocaleFromAcceptLanguage,
  USER_LOCALE_OPTIONS,
} from "./user-locale";

describe("user locale helpers", () => {
  it("resolves supported locales case-insensitively to canonical tags", () => {
    expect(isSupportedUserLocale("de-ch")).toBe(true);
    expect(resolveSupportedUserLocale("de-ch")).toBe("de-CH");
    expect(resolveSupportedUserLocale("  FR-fr  ")).toBe("fr-FR");
    expect(resolveSupportedUserLocale(" es-es ")).toBe("es-ES");
    expect(resolveSupportedUserLocale("fr-ca")).toBe("fr-CA");
    expect(resolveSupportedUserLocale("ja-jp")).toBe("ja-JP");
    expect(normalizeUserLocaleInput(" fr-fr ")).toBe("fr-FR");
    expect(normalizeUserLocaleInput("pt-BR")).toBe(DEFAULT_USER_LOCALE);
    expect(normalizeUserLocaleInput(null)).toBe(DEFAULT_USER_LOCALE);
  });

  it("resolves Accept-Language locales to canonical supported tags", () => {
    expect(resolveUserLocaleFromAcceptLanguage("de-ch,de;q=0.8")).toBe("de-CH");
    expect(resolveUserLocaleFromAcceptLanguage("fr-ca,fr;q=0.8")).toBe("fr-CA");
    expect(resolveUserLocaleFromAcceptLanguage("de;q=0.8")).toBe("de-DE");
  });

  it("matches Spanish regions before applying the language fallback", () => {
    for (const { value, sample } of USER_LOCALE_OPTIONS) {
      if (!value.startsWith("es-")) continue;
      expect(
        resolveUserLocaleFromAcceptLanguage(`${value.toLowerCase()},es;q=0.8`),
      ).toBe(value);
      expect(sample).toContain("2026");
    }
    expect(resolveUserLocaleFromAcceptLanguage("es")).toBe("es-ES");
    expect(resolveUserLocaleFromAcceptLanguage("es-US")).toBe("es-ES");
  });

  it("falls back to en-US when no supported locale is requested", () => {
    expect(resolveUserLocaleFromAcceptLanguage("pt-BR,ko-KR;q=0.9")).toBe(
      DEFAULT_USER_LOCALE,
    );
    expect(DEFAULT_USER_LOCALE).toBe("en-US");
  });

  it("exposes flat label-sorted options and formatting samples for all supported locales", () => {
    expect(USER_LOCALE_OPTIONS).toHaveLength(40);
    expect(
      new Set(USER_LOCALE_OPTIONS.map((option) => option.value)).size,
    ).toBe(40);
    expect(USER_LOCALE_OPTIONS.map((option) => option.label)).toEqual([
      "Dutch (Netherlands)",
      "English (Australia)",
      "English (Canada)",
      "English (Hong Kong)",
      "English (India)",
      "English (Singapore)",
      "English (Switzerland)",
      "English (United Kingdom)",
      "English (United States)",
      "French (Belgium)",
      "French (Canada)",
      "French (France)",
      "French (Switzerland)",
      "German (Austria)",
      "German (Germany)",
      "German (Switzerland)",
      "Italian (Italy)",
      "Italian (Switzerland)",
      "Japanese (Japan)",
      "Spanish (Argentina)",
      "Spanish (Bolivia)",
      "Spanish (Chile)",
      "Spanish (Colombia)",
      "Spanish (Costa Rica)",
      "Spanish (Cuba)",
      "Spanish (Dominican Republic)",
      "Spanish (Ecuador)",
      "Spanish (El Salvador)",
      "Spanish (Guatemala)",
      "Spanish (Honduras)",
      "Spanish (Latin America)",
      "Spanish (Mexico)",
      "Spanish (Nicaragua)",
      "Spanish (Panama)",
      "Spanish (Paraguay)",
      "Spanish (Peru)",
      "Spanish (Puerto Rico)",
      "Spanish (Spain)",
      "Spanish (Uruguay)",
      "Spanish (Venezuela)",
    ]);
    expect(Object.keys(USER_LOCALE_OPTIONS[0] ?? {}).toSorted()).toEqual([
      "label",
      "sample",
      "value",
    ]);
    expect(formatUserLocaleSample("en-US")).toBe("May 17, 2026 · 1,234,567.89");
  });
});
