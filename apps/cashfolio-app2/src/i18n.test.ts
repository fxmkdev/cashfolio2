import { describe, expect, it } from "vitest";
import { createAppI18n } from "./i18n";
import de from "./locales/de.json";
import en from "./locales/en.json";

type Messages = string | { [key: string]: Messages };

function messageParameters(messages: Messages): unknown {
  if (typeof messages === "string") {
    const names = messages.matchAll(/\{\{\s*-?\s*([^,}\s]+)/g);
    return new Set(Array.from(names, ([, name]) => name));
  }
  return Object.fromEntries(
    Object.entries(messages).map(([key, value]) => [
      key,
      messageParameters(value),
    ]),
  );
}

it("keeps named parameters in each German message and plural form", () => {
  // The CLI compares plural families as a group. English and German use
  // the same two forms, so we can also compare them individually.
  expect(messageParameters(de)).toEqual(messageParameters(en));
});

describe("display language", () => {
  it.each([
    ["en", "1 booking", "2 bookings", "Details for Rent & bills, 2 bookings"],
    ["de", "1 Buchung", "2 Buchungen", "Details zu Rent & bills, 2 Buchungen"],
  ] as const)(
    "uses %s plural forms and preserves book content",
    (language, one, other, announcement) => {
      const { t } = createAppI18n(language);
      expect(t("transactions:bookingCount", { count: 1 })).toBe(one);
      expect(t("transactions:bookingCount", { count: 2 })).toBe(other);
      expect(
        t("transactions:detailsAnnouncement", {
          description: "Rent & bills",
          count: 2,
        }),
      ).toBe(announcement);
    },
  );

  it("falls back to English without changing another request's store or language", () => {
    const first = createAppI18n("de");
    const second = createAppI18n("de");
    first.removeResourceBundle("de", "userSettings");
    expect(first.t("userSettings:heading")).toBe("User Settings");
    expect(first.t("transactions:bookingCount", { count: 0 })).toBe(
      "0 Buchungen",
    );
    expect(second.t("userSettings:heading")).toBe("Benutzereinstellungen");
    expect(createAppI18n("en").t("userSettings:heading")).toBe("User Settings");
    expect(second.language).toBe("de");
  });
});
