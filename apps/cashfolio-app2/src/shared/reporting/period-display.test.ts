import { describe, it, expect } from "vitest";
import { buildPeriodDisplay, periodDisplayUnits } from "./period-display";
import type { YearSpan } from "./multi-year-period";

function overview(yearCount = 5, requestedYears: YearSpan = 5) {
  const grouping = { gainsLossesBreakdown: { hierarchy: [] } };
  return {
    multiYear: { requestedYears, yearCount, monthCount: yearCount * 12 },
    stats: {
      income: 40000,
      expenses: 30000,
      savings: 10000,
      gainsLosses: -500,
      cashFlow: -1200,
      totalReturn: 9500,
      endOfPeriodAssets: 70000,
    },
    hasCashAccounts: true,
    historyScopeTotals: {
      income: {},
      expenses: {
        "group:food": 36000,
        "account:groceries": 36000,
        "account:repair": 1200,
        "account:refund": -7200,
      },
      cashFlow: {},
    },
    accountBreakdownsByGrouping: {
      accountStructure: grouping,
      assetClass: grouping,
    },
  };
}

describe("period display", () => {
  it.each([3, 5, 10] as const)(
    "uses the resolved divisor for %i years",
    (years) => {
      const report = overview(years, years);
      expect(buildPeriodDisplay(report).divisor).toBe(years);
      expect(buildPeriodDisplay(report, "monthlyAverage").divisor).toBe(
        years * 12,
      );
      expect(buildPeriodDisplay(report, "total").divisor).toBe(1);
    },
  );
  it.each([
    ["total", 36000, 1200, -7200],
    ["annualAverage", 7200, 240, -1440],
    ["monthlyAverage", 600, 20, -120],
  ] as const)(
    "keeps the same scopes, signs, rate and closing balances in %s",
    (unit, groceries, repair, refund) => {
      const report = overview();
      const display = buildPeriodDisplay(report, unit);
      expect(display.overview).toBe(report);
      expect(display.flow("expenses", "group:food").value).toBe(groceries);
      expect(display.flow("expenses", "account:groceries")).toMatchObject({
        value: groceries,
        total: 36000,
      });
      expect(display.flow("expenses", "account:repair").value).toBe(repair);
      expect(display.flow("expenses", "account:refund").value).toBe(refund);
      expect(display.flow("expenses", "account:inactive").value).toBe(0);
      expect(display.flow("cashFlow").value).toBe(-repair);
      expect(display.savingsRate).toBe(0.25);
      expect(display.overview.stats.endOfPeriodAssets).toBe(70000);
    },
  );
  it("uses two complete years in a short book and never divides by zero", () => {
    expect(
      buildPeriodDisplay(overview(2)).flow("expenses", "account:repair").value,
    ).toBe(600);
    expect(
      buildPeriodDisplay(overview(2), "monthlyAverage").flow(
        "expenses",
        "account:repair",
      ).value,
    ).toBe(50);
    expect(buildPeriodDisplay(overview(1), "annualAverage")).toMatchObject({
      unit: "total",
      units: ["total", "monthlyAverage"],
    });
    expect(buildPeriodDisplay(overview(0), "monthlyAverage")).toMatchObject({
      unit: "total",
      units: ["total"],
    });
    expect(periodDisplayUnits()).toEqual({
      defaultUnit: "total",
      units: ["total"],
    });
  });
  it("rounds canonical amounts half-even without reconstructing savings or return", () => {
    const report = overview(2);
    report.stats = {
      ...report.stats,
      income: 0.03,
      expenses: 0.01,
      savings: 0.02,
      gainsLosses: -0.01,
      totalReturn: 0.01,
    };
    const display = buildPeriodDisplay(report);
    expect(display.flow("income").value).toBe(0.02);
    expect(display.flow("expenses").value).toBe(0);
    expect(display.flow("savings").value).toBe(0.01);
    expect(display.flow("totalReturn").value).toBe(0);
    expect(display.flow("gainsLosses").value).toBe(0);
    expect(display.savingsRate).toBeCloseTo(2 / 3);
  });
  it("keeps the reconciliation intact and exposes only averaged fund movements", () => {
    const row = {
      opening: 2000,
      inflows: 600,
      outflows: 1800,
      movement: -1200,
      valuation: 100,
      change: -1100,
      closing: 900,
    };
    const display = buildPeriodDisplay(overview(), "monthlyAverage");
    expect(display.fundMovements("cash", row)).toMatchObject({
      inflows: { value: 10 },
      outflows: { value: 30 },
      movement: { value: -20, total: -1200 },
    });
    expect(row.opening + row.movement + row.valuation).toBe(row.closing);
    expect(
      buildPeriodDisplay({
        ...overview(),
        hasCashAccounts: false,
      }).fundMovements("cash", row).movement.value,
    ).toBeNull();
  });
});
