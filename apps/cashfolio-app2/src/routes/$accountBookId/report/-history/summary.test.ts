import { describe, expect, it } from "vitest";
import { baseOverview } from "../-page-view.story-fixtures";
import { historySummary } from "./summary";

const overview = {
  ...baseOverview,
  periodDateRange: {
    from: "2024-01-01T00:00:00.000Z",
    to: "2024-04-21T00:00:00.000Z",
  },
  minBookingDate: "2024-01-12T00:00:00.000Z",
  historyScopeTotals: {
    expenses: { "account:groceries": 600.01 },
    income: { "group:salary": 2520 },
    cashFlow: { "account:cash": -91 },
  },
};
function point(date: string, expenses: number) {
  return {
    periodValue: date.slice(0, 7),
    periodEndDate: date,
    periodLabel: date,
    expenses,
    income: 630,
    cashFlow: -20,
    gainsLosses: 5,
    netWorth: 5000 - expenses,
    totalReturn: 0,
    assets: 5000,
    liabilities: expenses,
    savings: 0,
  };
}
const points = [
  point("2024-01-31", 100),
  point("2024-02-29", 450),
  point("2024-03-31", 0),
  point("2024-04-21", 50),
];

describe("Report History summary", () => {
  it("spreads a December expense across the trailing year without changing the January total", () => {
    const earlier = [
      "01-31",
      "02-28",
      "03-31",
      "04-30",
      "05-31",
      "06-30",
      "07-31",
      "08-31",
      "09-30",
      "10-31",
      "11-30",
      "12-31",
    ].map((date) => point(`2023-${date}`, date === "12-31" ? 3200 : 2000));
    expect(
      historySummary(
        {
          ...overview,
          minBookingDate: "2023-01-01",
          periodDateRange: { from: "2024-01-01", to: "2024-01-15" },
          stats: { ...overview.stats, expenses: 850 },
        },
        [point("2024-01-15", 850)],
        "expenses",
        undefined,
        earlier,
      ),
    ).toEqual({
      total: 850,
      count: 12,
      average: 2100,
    });
  });
  it("keeps the authoritative total and averages the leap month and zero month only", () => {
    expect(
      historySummary(overview, points, "expenses", {
        kind: "account",
        label: "Groceries",
        value: "account:groceries",
      }),
    ).toEqual({
      total: 600.01,
      count: 2,
      average: 225,
    });
  });
  it("uses the report total and has no average without a full month", () => {
    expect(historySummary(overview, [points[0]], "expenses")).toEqual({
      total: overview.stats.expenses,
      count: 0,
      average: null,
    });
  });
  it("counts a full opening month, but excludes a partial rolling window start", () => {
    const full = { ...overview, minBookingDate: overview.periodDateRange.from };
    expect(
      historySummary(full, points, "income", {
        kind: "group",
        value: "group:salary",
        label: "Salary",
      }),
    ).toEqual({ total: 2520, count: 3, average: 630 });
    expect(
      historySummary(
        {
          ...full,
          periodDateRange: {
            ...full.periodDateRange,
            from: overview.minBookingDate,
          },
        },
        points,
        "cashFlow",
        { kind: "account", value: "account:cash", label: "Cash" },
      ),
    ).toEqual({ total: -91, count: 2, average: -20 });
  });
  it("uses the last balance even for a partial month", () => {
    expect(
      historySummary(overview, points, "netWorth", {
        kind: "account",
        value: "account:cash",
        label: "Cash",
      }),
    ).toEqual({ closingBalance: 4950 });
  });
  it.each([
    ["accountStructure", "group:investments", 1160],
    ["assetClass", "gain-loss-account:account-aapl-trading", 1100],
    ["assetClass", "asset-class:cancelled", 0],
  ] as const)("looks up %s Gain/Loss scope %s", (grouping, value, total) => {
    expect(
      historySummary(overview, points, "gainsLosses", {
        grouping,
        value,
        label: "Selected",
        kind: "gainLoss",
      }),
    ).toEqual({ total, count: 2, average: 5 });
  });
});
