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
  snapshots.mockImplementation(({ comparisonEnd }) => [
    { data: { selection: { to: comparisonEnd } } },
  ]);
  metrics.mockResolvedValue({
    totalReturn: 1,
    income: 1,
    expenses: 500,
    incomplete: { flows: true, balances: false },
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
});
afterEach(cleanupHistory);

it.each([
  ["year", "2026", "2021", "2021-03-17"],
  ["month", "2026-03", "2022-08", "2022-08-17"],
])(
  "loads only the selected earlier %s through the matching cutoff",
  async (granularity, comparisonPeriod, baselinePeriod, end) => {
    const result = await getPeriodHistory({
      data: {
        ...data,
        granularity,
        comparisonPeriod,
        baselinePeriod,
        pageSize: 1,
      },
    });
    expect(result.points).toMatchObject([
      { periodValue: baselinePeriod, periodEndDate: end + "T00:00:00.000Z" },
    ]);
    expect(snapshots).toHaveBeenCalledTimes(1);
    expect(loadHistoryOpeningBalancePoint).not.toHaveBeenCalled();
  },
);

it("uses the prior closed month without querying an opening balance", async () => {
  const result = await getPeriodHistory({
    data: {
      ...data,
      granularity: "month",
      comparisonPeriod: "2026-02",
      pageSize: 1,
    },
  });
  expect(result.points.map((p) => p.periodValue)).toEqual(["2026-01"]);
  expect(loadHistoryOpeningBalancePoint).not.toHaveBeenCalled();
  expect(snapshots).not.toHaveBeenCalled();
});

it.each([1, 12])(
  "uses separate cutoff snapshots for %i prior months",
  async (pageSize) => {
    const result = await getPeriodHistory({
      data: {
        ...data,
        granularity: "month",
        comparisonPeriod: "2026-03",
        pageSize,
      },
    });
    expect(result.points).toHaveLength(pageSize);
    expect(result.points.at(-1)).toMatchObject({
      periodValue: "2026-02",
      periodEndDate: "2026-02-17T00:00:00.000Z",
      expenses: 500,
      incomplete: { flows: true, balances: false },
    });
    expect(
      result.points.every((p) => p.periodEndDate.slice(8, 10) === "17"),
    ).toBe(true);
    expect(snapshots).toHaveBeenCalledTimes(pageSize);
    expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
    expect(result.freshness?.validUntil).toBe(0);
  },
);

it("computes scoped YTD windows from bounded snapshots even for inactive categories", async () => {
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
  { baselinePeriod: "2022" },
  { baselinePeriod: "2026", pageSize: 1 },
  { baselinePeriod: "2027", pageSize: 1 },
  { baselinePeriod: "2025-12", pageSize: 1 },
  { baselinePeriod: "2022", comparisonPeriod: undefined, pageSize: 1 },
  { comparisonPeriod: "2025-12" },
  { comparisonPeriod: "ytd" },
  { comparisonPeriod: "2026-03", granularity: "month", pageSize: 2 },
  {
    comparisonPeriod: "2026-03",
    granularity: "month",
    pageSize: 1,
    before: "2025-12",
  },
  { before: "2024" },
  { pageSize: 4 },
  { granularity: "month" },
])("rejects invalid comparison inputs %j", async (change) => {
  await expect(
    getPeriodHistory({ data: { ...data, ...change } }),
  ).rejects.toThrow("Invalid History comparison");
});
