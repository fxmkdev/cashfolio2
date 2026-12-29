import { describe, expect, it } from "vitest";
import { yearlyComparisons } from "@/shared/reporting/yearly-comparisons";
import {
  difference,
  matchesComparisons,
  yearlySummary,
} from "./yearly-history";
import type { ReportHistoryBatch } from "./monthly-history";

const overview = {
  selectedGranularity: "year" as const,
  selectedYear: 2026,
  selectedMonth: null,
  periodDateRange: { from: "2026-01-01", to: "2026-06-15" },
  minBookingDate: "2020-01-01",
  bookRevision: "test",
  referenceCurrency: "EUR",
};
function point(year: number, expenses: number) {
  return {
    periodValue: String(year),
    periodEndDate: `${year}-06-15T00:00:00.000Z`,
    periodLabel: String(year),
    expenses,
    assets: 200,
    liabilities: 50,
    netWorth: 150,
    totalReturn: 0,
    gainsLosses: 0,
    cashFlow: 0,
    savings: 0,
    income: 0,
  };
}
const earlier = [point(2023, 2400), point(2024, 2600), point(2025, 2800)];
const batch: ReportHistoryBatch = {
  revision: "test",
  referenceCurrency: "EUR",
  points: earlier,
  scopeSelection: {
    income: "total",
    expenses: "total",
    netWorth: "total",
    cashFlow: "total",
    gainsLosses: "total",
  },
  scopeOptions: {
    income: [],
    expenses: [],
    netWorth: [],
    cashFlow: [],
    gainsLosses: [],
  },
};

describe("yearly report comparisons", () => {
  it("matches the YTD cutoff including leap days", () => {
    expect(yearlyComparisons("2024-02-29", false, "2022-01-01")).toEqual([
      { periodValue: "2022", from: "2022-01-01", to: "2022-02-28" },
      { periodValue: "2023", from: "2023-01-01", to: "2023-02-28" },
    ]);
    expect(yearlyComparisons("2025-02-28", false, "2024-01-01")[0].to).toBe(
      "2024-02-28",
    );
  });
  it("preserves rolling month ends and compares consecutive twelve-month ranges", () => {
    expect(yearlyComparisons("2026-02-28", true, "2023-03-01")).toEqual([
      { periodValue: "12m-2024-02", from: "2023-03-01", to: "2024-02-29" },
      { periodValue: "12m-2025-02", from: "2024-03-01", to: "2025-02-28" },
    ]);
  });
  it("checks dates, count, revision, currency and period identifiers", () => {
    expect(matchesComparisons(overview, batch)).toBe(true);
    for (const change of [
      { revision: "changed" },
      { referenceCurrency: "USD" },
      { points: earlier.slice(1) },
      { points: earlier.map((p) => ({ ...p, periodEndDate: "2023-12-31" })) },
      { points: earlier.map((p) => ({ ...p, periodValue: "2026" })) },
    ])
      expect(matchesComparisons(overview, { ...batch, ...change })).toBe(false);
  });
  it("uses the selected report total and averages only the three earlier totals", () => {
    const summary = yearlySummary(
      overview,
      "expenses",
      3000,
      point(2026, 100),
      earlier,
      "en-US",
    );
    expect(summary).toMatchObject({ count: 3, average: 2600, previous: 2800 });
    expect(summary.points.map((p) => p.expenses)).toEqual([
      2400, 2600, 2800, 3000,
    ]);
    expect(summary.range).toContain("Jun");
  });
  it("includes a covered zero but excludes a partial opening year from flows", () => {
    const book = { ...overview, minBookingDate: "2023-02-01" };
    const summary = yearlySummary(
      book,
      "expenses",
      3000,
      point(2026, 0),
      [earlier[0], point(2024, 0), earlier[2]],
      "en-US",
    );
    expect(summary).toMatchObject({ average: 1400, count: 2, previous: 2800 });
    expect(summary.points).toHaveLength(3);
    const balance = yearlySummary(
      book,
      "netWorth",
      220,
      point(2026, 0),
      earlier,
      "en-US",
    );
    expect(balance).toMatchObject({ average: null, count: 3, previous: 150 });
    expect(balance.points).toHaveLength(4);
  });
  it.each([0, 1])("hides the average for %i prior years", (count) => {
    const summary = yearlySummary(
      { ...overview, minBookingDate: `${2026 - count}-01-01` },
      "expenses",
      3000,
      point(2026, 0),
      earlier.slice(3 - count),
      "en-US",
    );
    expect(summary).toMatchObject({
      average: null,
      count,
      previous: count ? 2800 : null,
    });
  });
  it("keeps signed changes and restricts percentages to positive baselines", () => {
    expect(difference(0.3, 0.2)).toEqual({ amount: 0.1, rate: 0.5 });
    expect(difference(-5, 10)).toEqual({ amount: -15, rate: -1.5 });
    expect(difference(5, 0)).toEqual({ amount: 5, rate: null });
    expect(difference(-5, -2)).toEqual({ amount: -3, rate: null });
  });
});
