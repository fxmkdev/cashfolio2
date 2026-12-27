import { createAppI18n } from "@/i18n";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { describe, expect, it } from "vitest";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";
import { getGainLossReconciliationPageTitle } from "./-page-title";

describe("getGainLossReconciliationPageTitle", () => {
  it("uses the fallback title when reconciliation data is unavailable", () => {
    expect(getGainLossReconciliationPageTitle(null, englishReportT)).toBe(
      "Gain/Loss Reconciliation",
    );
  });

  it.each([
    [
      "explicit-unattributed:missing-counterpart",
      "Nicht zugeordnet (kein Gegenkonto)",
    ],
    [
      "explicit-unattributed:multiple-counterparts",
      "Nicht zugeordnet (mehrere Gegenkonten)",
    ],
    ["real", "Unattributed (No Counterpart Account)"],
  ])("localizes only generated headings for %s", (accountId, expected) => {
    const reconciliation = {
      target: {
        accountId,
        accountName: "Unattributed (No Counterpart Account)",
        unitLabel: "EUR",
      },
    } as PeriodGainLossReconciliation;
    const t = createAppI18n("de").getFixedT(null, "reports");
    expect(getGainLossReconciliationPageTitle(reconciliation, t)).toBe(
      expected + " · EUR",
    );
  });

  it("matches the account and unit heading when reconciliation data exists", () => {
    const reconciliation = {
      target: {
        accountName: "Brokerage",
        unitLabel: "AAPL",
      },
    } as PeriodGainLossReconciliation;

    expect(
      getGainLossReconciliationPageTitle(reconciliation, englishReportT),
    ).toBe("Brokerage · AAPL");
  });
});
