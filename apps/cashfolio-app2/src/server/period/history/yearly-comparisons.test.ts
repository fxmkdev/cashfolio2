import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanupHistory,
  getPeriodHistory,
  loadHistoryOpeningBalancePoint,
  loadPeriodHistoryPoint,
  loadPeriodHistoryPointContext,
  resetHistory,
} from "./period-history.test-support";

const snapshots = vi.hoisted(() => vi.fn());
const metrics = vi.hoisted(() => vi.fn());
vi.mock("../base-data/period-base-data-loader.server", () => ({
  HISTORY_SNAPSHOT_LIMIT: 4,
  loadPeriodBaseDataSnapshots: snapshots,
}));
vi.mock("./period-history-point-metrics.server", () => ({
  loadPeriodHistoryPointMetrics: metrics,
}));
const data = {
  accountBookId: "book-1",
  granularity: "year",
  comparisonPeriod: "2026",
  pageSize: 3,
};
beforeEach(() => {
  resetHistory();
  loadPeriodHistoryPointContext.mockResolvedValue({
    revision: "revision",
    referenceCurrency: "CHF",
    accountBookStartDate: new Date("2020-04-20"),
    netWorthScopes: [],
    hasCashAccounts: true,
  });
});
afterEach(cleanupHistory);

it("computes scoped YTD windows from bounded snapshots even for inactive categories", async () => {
  snapshots.mockImplementation(({ comparisonEnd }) => [
    { data: { selection: { to: comparisonEnd } } },
  ]);
  metrics.mockResolvedValue({
    totalReturn: 1,
    income: 1,
    expenses: 500,
    savings: 1,
    cashFlow: 1,
    gainsLosses: 1,
    assets: 1,
    liabilities: 1,
    netWorth: 1,
    scopeOptions: {
      expenses: [],
      cashFlow: [],
      income: [],
      netWorth: [],
      gainsLosses: [],
    },
    scopedMetricValue: 0,
  });
  const result = await getPeriodHistory({
    data: {
      ...data,
      scopedMetric: "expenses",
      expenseScope: "account:groceries",
    },
  });
  expect(result.scopeSelection.expenses).toBe("account:groceries");
  expect(
    result.points.map((p) => [p.periodEndDate.slice(0, 10), p.expenses]),
  ).toEqual([
    ["2023-03-17", 0],
    ["2024-03-17", 0],
    ["2025-03-17", 0],
  ]);
  expect(snapshots).toHaveBeenCalledWith({
    accountBookId: "book-1",
    periods: ["2024"],
    expectedRevision: "revision",
    comparisonEnd: new Date("2024-03-17"),
  });
  expect(metrics).toHaveBeenCalledWith(
    expect.objectContaining({
      metricScopeFilter: { metric: "expenses", scope: "account:groceries" },
    }),
  );
  expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
  expect(result.freshness?.validUntil).toBe(0);
});

it.each([
  ["2025", ["2022", "2023", "2024"]],
  ["12m-2025-05", ["12m-2022-05", "12m-2023-05", "12m-2024-05"]],
] as const)(
  "reuses normal History points for %s",
  async (comparisonPeriod, expected) => {
    const result = await getPeriodHistory({
      data: { ...data, comparisonPeriod },
    });
    expect(result.points.map((p) => p.periodValue)).toEqual(expected);
    expect(loadHistoryOpeningBalancePoint).not.toHaveBeenCalled();
    expect(snapshots).not.toHaveBeenCalled();
  },
);

it.each([
  { comparisonPeriod: "2025-12" },
  { comparisonPeriod: "ytd" },
  { before: "2024" },
  { pageSize: 4 },
  { granularity: "month" },
])("rejects invalid comparison inputs %j", async (change) => {
  await expect(
    getPeriodHistory({ data: { ...data, ...change } }),
  ).rejects.toThrow("Invalid History comparison");
});
