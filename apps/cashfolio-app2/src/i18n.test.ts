import { describe, expect, it } from "vitest";
import { createAppI18n } from "./i18n";
import de from "./locales/de.json";
import en from "./locales/en.json";
import es from "./locales/es.json";

type Messages = string | { [key: string]: Messages };

function messageParameters(
  messages: Messages,
  path: string,
  includeMany = false,
): unknown {
  if (typeof messages === "string") {
    expect(messages.trim(), `${path} must not be blank`).not.toBe("");
    const names = messages.matchAll(/\{\{\s*-?\s*([^,}\s]+)/g);
    return new Set(Array.from(names, ([, name]) => name));
  }
  return Object.fromEntries(
    Object.entries(messages).flatMap(([key, value]) => {
      const parameters = messageParameters(
        value,
        `${path}.${key}`,
        includeMany,
      );
      const entries = [[key, parameters]];
      if (includeMany && key.endsWith("_other")) {
        entries.push([key.replace(/_other$/, "_many"), parameters]);
      }
      return entries;
    }),
  );
}

it("requires nonblank messages and matching parameters in each plural form", () => {
  expect(messageParameters(de, "de")).toEqual(messageParameters(en, "en"));
  // Spanish also uses "many" for whole millions, with the plural parameters.
  expect(messageParameters(es, "es")).toEqual(
    messageParameters(en, "en", true),
  );
});

describe("display language", () => {
  it.each([
    ["es", "1 apunte", "2 apuntes", "Detalles de Rent & bills, 2 apuntes"],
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

  it("selects the Spanish many form for a million and other for zero", () => {
    const i18n = createAppI18n("es");
    i18n.addResource("es", "transactions", "bookingCount_many", "millones");
    expect(i18n.t("transactions:bookingCount", { count: 1_000_000 })).toBe(
      "millones",
    );
    expect(i18n.t("transactions:bookingCount", { count: 0 })).toBe("0 apuntes");
  });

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
