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

it("keeps low-year windows and cursors padded, including complete years", async () => {
  loadPeriodHistoryPointContext.mockResolvedValue({
    revision: "revision",
    referenceCurrency: "CHF",
    accountBookStartDate: new Date("0100-01-01"),
    holdingAccountsResolved: [],
    netWorthScopes: [],
    hasCashAccounts: true,
  });
  const request = {
    ...data,
    lifetimePeriod: "all-time_0100-02-01_0120-12-31",
    pageSize: 20,
  };
  const recent = await getPeriodHistory({
    data: { ...request, before: "0121" },
  });
  expect(recent.nextBefore).toBe("0101");
  expect(recent.points[0]).toMatchObject({
    periodValue: "0101",
    periodStartDate: "0101-01-01",
  });
  expect(loadPeriodHistoryPoint.mock.calls[0][0].period).toBe(
    "all-time_0101-01-01_0101-12-31",
  );
  const oldest = await getPeriodHistory({
    data: { ...request, before: recent.nextBefore },
  });
  expect(oldest.nextBefore).toBeUndefined();
  expect(oldest.points[0]).toMatchObject({
    periodValue: "0100",
    periodStartDate: "0100-02-01",
  });
});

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
