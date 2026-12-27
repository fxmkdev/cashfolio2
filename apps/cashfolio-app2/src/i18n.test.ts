import { describe, expect, it } from "vitest";
import { createAppI18n } from "./i18n";
import de from "./locales/de.json";
import en from "./locales/en.json";

type Messages = string | { [key: string]: Messages };

function messageParameters(messages: Messages, path: string): unknown {
  if (typeof messages === "string") {
    expect(messages.trim(), `${path} must not be blank`).not.toBe("");
    const names = messages.matchAll(/\{\{\s*-?\s*([^,}\s]+)/g);
    return new Set(Array.from(names, ([, name]) => name));
  }
  return Object.fromEntries(
    Object.entries(messages).map(([key, value]) => [
      key,
      messageParameters(value, `${path}.${key}`),
    ]),
  );
}

it("requires nonblank messages and matching parameters in each plural form", () => {
  // The CLI compares plural families as a group. English and German use
  // the same two forms, so we can also compare them individually.
  expect(messageParameters(de, "de")).toEqual(messageParameters(en, "en"));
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

  it("tries the German other form before falling back to English", () => {
    const i18n = createAppI18n("de");
    i18n.addResource("de", "transactions", "bookingCount_one", "");
    expect(i18n.t("transactions:bookingCount", { count: 1 })).toBe(
      "1 Buchungen",
    );

    i18n.addResource("de", "transactions", "bookingCount_other", "");
    expect(i18n.t("transactions:bookingCount", { count: 1 })).toBe("1 booking");
  });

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
