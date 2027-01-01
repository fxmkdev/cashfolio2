import { expect, test } from "vitest";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import { breakdownDestinations } from "./-history-destinations";
import { chartHistoryId } from "./-chart-history";

const account = {
  value: "account:a",
  kind: "account",
  label: "Shared",
} as const;
const group = { value: "group:g", kind: "group", label: "Shared" } as const;
const options = {
  expenses: [group, account, { ...account, value: "account:b" }],
  income: [group],
  netWorth: [group, account, { ...account, value: "account:virtual:clearing" }],
  gainsLosses: [
    { ...group, grouping: "accountStructure" },
    { ...account, grouping: "accountStructure" },
    {
      value: "asset-class:cash",
      kind: "gainLoss",
      label: "Cash",
      grouping: "assetClass",
    },
    {
      value: "gain-loss-investment:cash:fx:CHF",
      kind: "gainLoss",
      label: "CHF",
      grouping: "assetClass",
    },
    {
      value: "gain-loss-account:a",
      kind: "gainLoss",
      label: "Shared",
      grouping: "assetClass",
    },
  ],
} satisfies Record<string, HistoryScopeOption[]>;

test("matches within the requested metric by full ID, regardless of duplicate names", () => {
  const expenses = breakdownDestinations("expenses", "Expenses", options);
  expect(expenses.get("account:b")).toEqual({
    metric: "expenses",
    scope: "account:b",
    label: "Shared",
  });
  expect(expenses.get("group:g")?.scope).toBe("group:g");
  expect(expenses.get("Shared")).toBeUndefined();
  const income = breakdownDestinations("income", "Income", options);
  expect(income.get("account:a")).toBeUndefined();
  expect(income.get("group:g")?.metric).toBe("income");
});

test("keeps distinct Gain/Loss scopes for the two groupings", () => {
  const destinations = breakdownDestinations(
    "gainsLosses",
    "Gain/Loss",
    options,
  );
  for (const { value } of options.gainsLosses) {
    expect(destinations.get(value)).toMatchObject({
      metric: "gainsLosses",
      scope: value,
    });
  }
  expect(destinations.has("gain-loss-investment:cash")).toBe(false);
});

test.each(["assets", "liabilities"] as const)(
  "links %s accounts to signed Net Worth while keeping the original total",
  (metric) => {
    const destinations = breakdownDestinations(metric, metric, options);
    expect([...destinations.keys()]).toEqual(["total", "account:a"]);
    expect(destinations.get("total")).toMatchObject({ metric, scope: "total" });
    expect(destinations.get("account:a")).toMatchObject({
      metric: "netWorth",
      scope: "account:a",
    });
  },
);

test("ignores isolated comparison ticks, Other and waterfall totals", () => {
  const bar = {
    id: "account:a",
    label: "A",
    kind: "account" as const,
    amount: 10,
    baseline: 20,
    amountLabel: "10",
    percentage: 100,
    percentageLabel: "100%",
    isDrillable: false,
  };
  expect(chartHistoryId(bar, undefined, 5)).toBe(bar.id);
  expect(chartHistoryId(bar, undefined, 20)).toBeUndefined();
  expect(
    chartHistoryId({ ...bar, kind: "other" }, undefined, 5),
  ).toBeUndefined();
  const waterfall = {
    id: "group:g",
    label: "Group",
    isDrillable: true,
    totalGainLoss: 10,
  };
  expect(chartHistoryId(waterfall)).toBe(waterfall.id);
  expect(chartHistoryId(waterfall, "total")).toBeUndefined();
  expect(chartHistoryId(waterfall, "subtotal")).toBeUndefined();
  expect(chartHistoryId(undefined)).toBeUndefined();
});
