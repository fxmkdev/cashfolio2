import { MantineProvider } from "@mantine/core";
import { createAppI18n } from "@/i18n";
import { I18nextProvider } from "react-i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatUserLocaleSample } from "@/user-locale";
import { UserSettingsPageView, changedSettings } from "./-page-view";

function normalizeRenderedSample(value: string) {
  return value.replaceAll("&#x27;", "'").replaceAll("’", "'");
}

describe("UserSettingsPageView", () => {
  it("sends only changed settings, preserving browser formats and disabled preferences", () => {
    const settings = {
      profileAvailable: true,
      name: "Ada",
      avatarUrl: "",
      initials: "A",
      locale: "fr-CH" as const,
      language: "de" as const,
      enabledLanguages: ["en", "de"] as ("en" | "de")[],
    };
    expect(changedSettings(settings, settings, true)).toEqual({
      locale: "fr-CH",
    });
    expect(changedSettings(settings, { ...settings, language: "en" })).toEqual({
      language: "en",
    });
    expect(
      changedSettings(settings, {
        ...settings,
        language: null,
        locale: "de-AT",
      }),
    ).toEqual({ language: null, locale: "de-AT" });
    expect(
      changedSettings(
        { ...settings, enabledLanguages: ["en"] },
        { ...settings, language: "en", name: "Ada L." },
      ),
    ).toEqual({ name: "Ada L." });
  });
  it.each([
    ["en", "User Settings"],
    ["de", "Benutzereinstellungen"],
  ] as const)(
    "renders the %s heading independently of regional format",
    (language, heading) => {
      const markup = renderToStaticMarkup(
        createElement(
          I18nextProvider,
          { i18n: createAppI18n(language) },
          createElement(
            MantineProvider,
            null,
            createElement(UserSettingsPageView, {
              returnTarget: null,
              settings: {
                profileAvailable: true,
                name: "Ada Lovelace",
                avatarUrl: "https://example.test/ada.png",
                initials: "AL",
                locale: "de-CH",
                language: null,
                enabledLanguages: ["en", "de"],
              },
              onSubmit: vi.fn(),
            }),
          ),
        ),
      );

      expect(markup).toContain(heading);
      expect(markup).not.toContain("Sign-In & Security");
      expect(markup).not.toContain("https://tenant.logto.app/account/security");
      expect(markup).toContain("Name");
      const german = language === "de";
      expect(markup).toContain(german ? "Avatar-URL" : "Avatar URL");
      expect(markup).toContain(
        german ? "Regionales Format" : "Regional Format",
      );
      expect(markup).toContain(
        german ? "Browsersprache verwenden" : "Use Browser Language",
      );
      expect(markup).not.toContain("Logto");
      expect(markup).toContain(
        german ? "Deutsch (Schweiz)" : "German (Switzerland)",
      );
      expect(normalizeRenderedSample(markup)).toContain(
        normalizeRenderedSample(
          `${german ? "Beispiel" : "Example"}: ${formatUserLocaleSample("de-CH")}`,
        ),
      );
      expect(markup).not.toContain("Locale is stored");
      expect(markup).toContain('value="Ada Lovelace"');
      expect(markup).toContain('value="https://example.test/ada.png"');
      expect(markup).toContain('src="https://example.test/ada.png"');
    },
  );
});
