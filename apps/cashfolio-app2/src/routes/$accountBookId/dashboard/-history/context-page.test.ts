import { historyCalendar } from "./chart-range";
import type { ReportHistoryBatch } from "./monthly-history";
import { expect, it, vi } from "vitest";
import { historyBatch, monthlyActuals, olderBook } from "./card.story-fixtures";
import { readContextPage, type ContextSource } from "./context-page";
import type { LoadReportHistory } from "./use-report-history";

const freshness = {
  userId: "user",
  utcDay: "2026-03-28",
  publication: "2026-03-27",
  revision: "example",
  validUntil: 0,
};
const base = { ...historyBatch, freshness };
const source: ContextSource = {
  accountBookId: "book",
  locale: "en-US",
  overview: olderBook,
  base,
  view: { metric: "totalReturn", scope: "total" },
};
const years = historyCalendar(source, true);
const months = historyCalendar(source, false);
const page = {
  ...base,
  points: [
    {
      ...base.points[0],
      periodValue: "2022",
      periodStartDate: "2022-01-01",
      periodEndDate: "2022-12-31",
    },
  ],
};
const signal = new AbortController().signal;
it("retains the verified scope and uses an exclusive month cursor", async () => {
  const loadHistory = vi.fn<LoadReportHistory>(async ({ data }) => ({
    ...monthlyActuals(data),
    freshness,
    scopeSelection: { ...base.scopeSelection, expenses: "account:groceries" },
  }));
  const monthly: ContextSource = {
    ...source,
    loadHistory,
    overview: { ...olderBook, selectedGranularity: "month" },
    view: { metric: "expenses", scope: "account:groceries" },
  };
  const result = await readContextPage(
    monthly,
    months,
    { left: 25, last: 48 },
    signal,
  );
  expect(loadHistory).toHaveBeenCalledWith(
    expect.objectContaining({
      signal,
      data: {
        accountBookId: "book",
        locale: "en-US",
        includeValuation: true,
        granularity: "month",
        pageSize: 24,
        before: "2025-04",
        scopedMetric: "expenses",
        expenseScope: "account:groceries",
      },
    }),
  );
  expect(result?.[0].periodValue).toBe("2023-04");
  expect(result?.at(-1)?.periodEndDate).toBe("2025-03-31");
  expect(
    await readContextPage(
      { ...monthly, loadHistory: async () => base },
      months,
      { left: 46, last: 48 },
      signal,
    ),
  ).toBeNull();
});

it.each([
  { revision: "changed" },
  { referenceCurrency: "USD" },
  { points: [] },
  { points: [{ ...page.points[0], periodValue: "2021" }] },
  { points: [{ ...page.points[0], periodEndDate: "2022-03-28" }] },
  {
    scopeSelection: {
      ...base.scopeSelection,
      income: "account:salary" as const,
    },
  },
  { freshness: undefined },
  { freshness: { ...freshness, revision: "other" } },
  { freshness: { ...freshness, userId: "other" } },
  { freshness: { ...freshness, utcDay: "2026-03-29" } },
  { freshness: { ...freshness, publication: "2026-03-28" } },
])("rejects a mismatched context page %j", async (change) => {
  const loadHistory: LoadReportHistory = async () => ({ ...page, ...change });
  expect(
    await readContextPage(
      { ...source, loadHistory },
      years,
      { left: 1, last: 1 },
      signal,
    ),
  ).toBeNull();
});
it("loads real calendar years for rolling reports with exact coverage", async () => {
  const loadHistory = vi.fn<LoadReportHistory>(async () => page);
  const result = await readContextPage(
    { ...source, view: { metric: "netWorth", scope: "total" }, loadHistory },
    years,
    { left: 1, last: 1 },
    signal,
  );
  expect(result).toEqual(page.points);
  expect(loadHistory.mock.calls[0][0].data).toMatchObject({
    annualReport: true,
    before: "2023",
    lifetimePeriod: "all-time_2022-01-01_2022-12-31",
  });
});
it("loads all active children once per window and rejects scalar and wrong-parent pages", async () => {
  const travel = {
    option: { label: "Travel", kind: "group", value: "group:travel" },
    amount: "400",
  } as const;
  const point = page.points[0];
  const loadHistory = vi.fn<LoadReportHistory>(async () => ({
    ...page,
    points: [{ ...point, children: [travel] }],
  }));
  const query: ContextSource = {
    ...source,
    view: { metric: "expenses", scope: "total" },
    breakdown: true,
    loadHistory,
  };
  const window = { left: 1, last: 1 };
  expect(
    (await readContextPage(query, years, window, signal))?.[0].children,
  ).toEqual([travel]);
  expect(loadHistory).toHaveBeenCalledTimes(1);
  expect(loadHistory.mock.calls[0][0].data).toMatchObject({
    breakdown: true,
    scopedMetric: "expenses",
    expenseScope: "total",
  });
  loadHistory.mockResolvedValueOnce(page);
  expect(await readContextPage(query, years, window, signal)).toBeNull();
  loadHistory.mockResolvedValueOnce({
    ...page,
    points: [
      {
        ...point,
        children: [
          {
            ...travel,
            option: { ...travel.option, parentValue: "group:other" },
          },
        ],
      },
    ],
  });
  expect(await readContextPage(query, years, window, signal)).toBeNull();
});

it("discards an obsolete response even when a loader ignores abort", async () => {
  const controller = new AbortController();
  const loadHistory = async () => {
    controller.abort();
    return page;
  };
  await expect(
    readContextPage(
      { ...source, loadHistory },
      years,
      { left: 1, last: 1 },
      controller.signal,
    ),
  ).rejects.toMatchObject({ name: "AbortError" });
});

it("shares total pages across metrics and validates each scoped page before combining values", async () => {
  const metrics = [
    { metric: "income", scope: "total", available: true },
    { metric: "expenses", scope: "total", available: true },
    { metric: "expenses", scope: "account:groceries", available: true },
  ] satisfies ReportHistoryBatch["metrics"];
  const loadHistory = vi.fn<LoadReportHistory>(async ({ data }) => {
    const page = monthlyActuals(data);
    return {
      ...page,
      freshness,
      scopeSelection: {
        ...base.scopeSelection,
        expenses: data.expenseScope ?? "total",
      },
      points: page.points.map((p) => ({
        ...p,
        expenses: data.expenseScope ? 50 : 200,
      })),
    };
  });
  const read = () =>
    readContextPage(
      { ...source, base: { ...base, metrics }, loadHistory },
      months,
      { left: 47, last: 48 },
      signal,
    );
  const result = await read();
  expect(result?.[0].valuesBySeries?.map((v) => v?.amount)).toEqual([
    2500, 200, 50,
  ]);
  expect(loadHistory).toHaveBeenCalledTimes(2);
  loadHistory.mockResolvedValueOnce({ ...base, revision: "other" });
  expect(await read()).toBeNull();
});
