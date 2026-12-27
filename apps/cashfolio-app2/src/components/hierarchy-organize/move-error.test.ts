import { describe, expect, it } from "vitest";
import { createAppI18n } from "@/i18n";
import { moveError } from "./move-error";

describe("move previews", () => {
  const t = createAppI18n("de").getFixedT(null, "mutation");
  it("shows the conflicting translation even in English previews", () => {
    const error = {
      code: "assetClassNameConflict",
      name: "Aktien",
      defaultId: "EQUITIES",
      language: "de",
    };
    expect(
      moveError(error, createAppI18n("en").getFixedT(null, "mutation")),
    ).toContain("“Equities” appears as “Aktien” in German");
  });
  it.each([
    ["Select an available sibling for placement.", "derselben Ebene"],
    ["Select an available destination.", "Ziel"],
    [
      "The selected parent is no longer available. Refresh and choose another parent.",
      "übergeordnete",
    ],
    [
      "An item is no longer available. Refresh the hierarchy.",
      "nicht mehr verfügbar",
    ],
    ["Select each item only once.", "nur einmal"],
    ["Select at least one account or group.", "mindestens einen Eintrag"],
    ["Choose items from the same hierarchy.", "derselben Hierarchie"],
    [
      "An item cannot be moved into itself or its descendants.",
      "untergeordneten Einträge",
    ],
    [
      "Items must use their parent group's Cash Account setting.",
      "Zahlungskonto",
    ],
    ["Only currency accounts can be included in cash flow.", "Währungskonten"],
  ])("translates the planner error %s", (message, text) => {
    expect(moveError(new Error(message), t)).toContain(text);
  });
  it("distinguishes account and category constraints", () => {
    const archived = new Error(
      "Active accounts and groups cannot belong to an archived group.",
    );
    expect(moveError(archived, t)).toContain("Aktive Konten");
    expect(moveError(archived, t, true)).toContain("Aktive Kategorien");
    const duplicate = new Error(
      "An account with this name already exists in this group",
    );
    expect(moveError(duplicate, t, true)).toBe(t("duplicateCategory"));
    expect(moveError(duplicate, t)).toBe(t("duplicateAccount"));
  });
  it.each([null, new Error("private diagnostics")])(
    "never exposes unknown failures",
    (error) => {
      expect(moveError(error, t)).toBe(t("organize:invalidMove"));
    },
  );
});
