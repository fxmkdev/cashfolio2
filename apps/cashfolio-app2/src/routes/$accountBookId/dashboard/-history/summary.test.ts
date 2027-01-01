import { describe, expect, it } from "vitest";
import { baseOverview } from "../-page-view.story-fixtures";
import { historySummary } from "./summary";

const overview = {
  ...baseOverview,
  selectedGranularity: "year" as const,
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
  const month = {
    ...baseOverview,
    minBookingDate: "2024-01-12",
    periodDateRange: { from: "2024-04-01", to: "2024-04-21" },
  };
  const category = {
    kind: "account",
    label: "Groceries",
    value: "account:groceries",
  } as const;
  it("keeps the selected category amount for a partial month", () => {
    expect(historySummary(month, points, "expenses", category)).toEqual({
      total: 50,
    });
    expect(historySummary(month, points, "expenses")).toMatchObject({
      total: month.stats.expenses,
    });
  });
  it("counts a closed selected month with no activity in the category", () => {
    const march = {
      ...month,
      periodDateRange: { from: "2024-03-01", to: "2024-03-31" },
    };
    expect(
      historySummary(march, points.slice(0, 3), "expenses", category),
    ).toEqual({
      total: 0,
    });
  });
  it("keeps the authoritative scoped total even when rounded bars differ", () => {
    expect(
      historySummary(overview, points, "expenses", {
        kind: "account",
        label: "Groceries",
        value: "account:groceries",
      }),
    ).toEqual({
      total: 600.01,
    });
  });
  it("uses the report total and has no average without a full month", () => {
    expect(historySummary(overview, [points[0]], "expenses")).toEqual({
      total: overview.stats.expenses,
    });
  });
  it("uses scoped income and signed cash flows for the report range", () => {
    const full = { ...overview, minBookingDate: overview.periodDateRange.from };
    expect(
      historySummary(full, points, "income", {
        kind: "group",
        value: "group:salary",
        label: "Salary",
      }),
    ).toEqual({ total: 2520 });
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
    ).toEqual({ total: -91 });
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
    ).toEqual({ total });
  });
});
