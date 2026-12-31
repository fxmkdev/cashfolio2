import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanupHistory,
  loadPeriodHistoryPoint,
  loadPeriodHistoryPointContext,
  resetHistory,
} from "./period-history.test-support";
import { getPeriodHistory } from "./period-history";

const data = {
  accountBookId: "book",
  lifetimePeriod: "all-time_2012-07-15_2026-07-14",
  annualReport: true,
  overviewRevision: "revision",
  granularity: "year",
  pageSize: 15,
  before: "2027",
};
beforeEach(() => {
  resetHistory();
  vi.setSystemTime(new Date("2026-07-15"));
  loadPeriodHistoryPointContext.mockResolvedValue({
    revision: "revision",
    referenceCurrency: "CHF",
    accountBookStartDate: new Date("2012-07-15"),
    holdingAccountsResolved: [],
    netWorthScopes: [],
    hasCashAccounts: true,
  });
});
afterEach(cleanupHistory);

it("uses exact edge periods and preserves the last cutoff across midnight", async () => {
  vi.setSystemTime(new Date("2026-07-16"));
  const result = await getPeriodHistory({ data });
  expect(result.points).toHaveLength(15);
  expect(result.nextBefore).toBeUndefined();
  expect(
    loadPeriodHistoryPoint.mock.calls.map(([args]) => args.period),
  ).toEqual([
    "all-time_2012-07-15_2012-12-31",
    ...Array.from({ length: 13 }, (_, i) => String(2013 + i)),
    "all-time_2026-01-01_2026-07-14",
  ]);
  expect(result.points[0].periodStartDate).toBe("2012-07-15");
});
it("clips both ends of one partial year", async () => {
  const result = await getPeriodHistory({
    data: { ...data, lifetimePeriod: "all-time_2026-02-05_2026-07-14" },
  });
  expect(result.points).toHaveLength(1);
  expect(loadPeriodHistoryPoint.mock.calls[0][0].period).toBe(
    "all-time_2026-02-05_2026-07-14",
  );
});
it.each([
  { before: "2028" },
  { before: "2012" },
  { before: "2026-02" },
  { pageSize: 101 },
  { lifetimePeriod: "all-time_2012-07-15_2026-07-15" },
  { annualReport: undefined },
  { granularity: "month" },
])("rejects invalid windows %o", async (patch) => {
  await expect(
    getPeriodHistory({ data: { ...data, ...patch } }),
  ).rejects.toThrow();
  expect(loadPeriodHistoryPoint).not.toHaveBeenCalled();
});
