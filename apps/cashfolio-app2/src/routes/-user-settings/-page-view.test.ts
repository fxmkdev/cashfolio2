import { MantineProvider } from "@mantine/core";
import { createAppI18n } from "@/i18n";
import { I18nextProvider } from "react-i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { formatUserLocaleSample } from "@/user-locale";
import { UserSettingsPageView } from "./-page-view";

function normalizeRenderedSample(value: string) {
  return value.replaceAll("&#x27;", "'").replaceAll("’", "'");
}

describe("UserSettingsPageView", () => {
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
      expect(markup).toContain("Avatar URL");
      expect(markup).toContain("Regional Format");
      expect(markup).toContain("choose how dates and numbers");
      expect(markup).not.toContain("Logto");
      expect(markup).toContain("German (Switzerland)");
      expect(normalizeRenderedSample(markup)).toContain(
        normalizeRenderedSample(`Example: ${formatUserLocaleSample("de-CH")}`),
      );
      expect(markup).not.toContain("Locale is stored");
      expect(markup).toContain('value="Ada Lovelace"');
      expect(markup).toContain('value="https://example.test/ada.png"');
      expect(markup).toContain('src="https://example.test/ada.png"');
    },
  );
});
