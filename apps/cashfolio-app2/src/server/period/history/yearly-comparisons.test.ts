import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanupHistory,
  getPeriodHistory,
  loadHistoryOpeningBalancePoint,
  loadPeriodHistoryPoint,
  loadPeriodHistoryPointContext,
  resetHistory,
} from "./period-history.test-support";
import { readPeriodHistoryMetricsBatch } from "../cache/period-history-metrics-cache.server";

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
it("separates embedded monthly pricing evidence from standalone and handles partial comparisons", async () => {
  const scope = { scopedMetric: "netWorth", netWorthScope: "account:debt" };
  const monthly = {
    ...scope,
    accountBookId: "book-1",
    granularity: "month",
    pageSize: 1,
    before: "2026-03",
  };
  await getPeriodHistory({ data: monthly });
  await getPeriodHistory({ data: { ...monthly, includeValuation: true } });
  expect(
    vi
      .mocked(readPeriodHistoryMetricsBatch)
      .mock.calls.map(([args]) => args.valuationMode),
  ).toEqual([undefined, "embedded"]);
  const filter = { metric: "netWorth", scope: "account:debt" };
  expect(readPeriodHistoryMetricsBatch).toHaveBeenLastCalledWith(
    expect.objectContaining({ metricScopeFilter: filter }),
  );
  const result = await getPeriodHistory({
    data: { ...data, ...scope, includeValuation: true },
  });
  expect(metrics).toHaveBeenCalledWith(
    expect.objectContaining({
      valuationMode: "embedded",
      metricScopeFilter: filter,
    }),
  );
  expect(result.points[0].periodEndDate).toContain("2023-03-17");
});

it.each([
  ["lastYear", "2025-03"],
  ["months_2023-06-01_2023-06-30", "2023-06"],
])(
  "reads exactly one elapsed snapshot for %s",
  async (comparisonMode, periodValue) => {
    const result = await getPeriodHistory({
      data: {
        ...data,
        comparisonPeriod: "2026-03",
        granularity: "month",
        comparisonMode,
        pageSize: 1,
      },
    });
    expect(result.points).toMatchObject([
      {
        periodValue,
        periodEndDate: periodValue + "-17T00:00:00.000Z",
        incomplete: { flows: true },
      },
    ]);
    expect(snapshots).toHaveBeenCalledTimes(1);
  },
);

it("reads the exact custom range after clipping the report to yesterday", async () => {
  const result = await getPeriodHistory({
    data: {
      ...data,
      comparisonPeriod: "months_2026-01-01_2026-03-31",
      comparisonMode: "months_2025-12-01_2026-02-28",
      pageSize: 1,
    },
  });
  expect(result.points).toMatchObject([
    {
      periodValue: "months_2025-12-01_2026-02-17",
      periodEndDate: "2026-02-17T00:00:00.000Z",
    },
  ]);
  expect(loadPeriodHistoryPoint).toHaveBeenCalledTimes(1);
});
it("ignores a start outside the book without reading a snapshot", async () => {
  const result = await getPeriodHistory({
    data: {
      ...data,
      comparisonMode: "years_2020-01-01_2020-12-31",
      pageSize: 1,
    },
  });
  expect(result.points).toEqual([]);
  expect(snapshots).not.toHaveBeenCalled();
  expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
});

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

const context = {
  ...data,
  includeValuation: true,
  contextYearOffset: 3,
  pageSize: 2,
};
it("loads additional YTD points without changing the comparison baseline", async () => {
  const result = await getPeriodHistory({
    data: {
      ...context,
      scopedMetric: "expenses",
      expenseScope: "account:groceries",
    },
  });
  expect(
    result.points.map((p) => [p.periodEndDate.slice(0, 10), p.expenses]),
  ).toEqual([
    ["2021-03-17", 0],
    ["2022-03-17", 0],
  ]);
  const ordinary = await getPeriodHistory({ data });
  expect(ordinary.points.map((p) => p.periodValue)).toEqual([
    "2023",
    "2024",
    "2025",
  ]);
});
it("loads rolling context using the selected end month", async () => {
  const result = await getPeriodHistory({
    data: { ...context, comparisonPeriod: "12m-2025-05" },
  });
  expect(result.points.map((p) => p.periodValue)).toEqual([
    "12m-2020-05",
    "12m-2021-05",
  ]);
  expect(snapshots).not.toHaveBeenCalled();
});
it.each([
  { contextYearOffset: -1 },
  { contextYearOffset: 2 },
  { contextYearOffset: 3.5 },
  { contextYearOffset: 9999 },
  { pageSize: 4 },
  { includeValuation: undefined },
  { comparisonPeriod: undefined },
  { comparisonMode: "lastYear", pageSize: 1 },
  { comparisonPeriod: "2025-02", granularity: "month", pageSize: 1 },
])("rejects an invalid context window %j", async (change) => {
  await expect(
    getPeriodHistory({ data: { ...context, ...change } }),
  ).rejects.toThrow("Invalid History context window.");
});
