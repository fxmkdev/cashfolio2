import { createAppI18n } from "@/i18n";
import { describe, expect, it } from "vitest";
import { getManagementTabs } from "@/shared/accounts/account-tabs";
import { getEntityLabel } from "./labels";

describe("account management labels", () => {
  it("separates editable category tabs from balance accounts and system accounts", () => {
    expect(getManagementTabs("accounts").map((tab) => tab.value)).toEqual([
      "BALANCE",
    ]);
    expect(getManagementTabs("categories").map((tab) => tab.value)).toEqual([
      "EQUITY-INCOME",
      "EQUITY-EXPENSE",
    ]);
    const t = createAppI18n("en").getFixedT(null, "common");
    expect(getEntityLabel(t, "account", "categories")).toBe("Category");
    expect(getEntityLabel(t, "accountGroup", "categories")).toBe(
      "Category Group",
    );
  });

  it("uses localized nouns in action titles", () => {
    const t = createAppI18n("de").getFixedT(null, "common");
    expect(t("deleteTitle", { entity: getEntityLabel(t, "account") })).toBe(
      "Konto löschen",
    );
    expect(
      t("archiveTitle", {
        entity: getEntityLabel(t, "accountGroup", "categories"),
      }),
    ).toBe("Kategoriegruppe archivieren");
  });
});
