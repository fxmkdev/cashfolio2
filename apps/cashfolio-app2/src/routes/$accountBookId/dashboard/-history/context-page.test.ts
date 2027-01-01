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
const page = {
  ...base,
  points: [
    { ...base.points[0], periodValue: "2022", periodEndDate: "2022-03-27" },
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
  const result = await readContextPage(monthly, 12, 60, signal);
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
      12,
      15,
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
    await readContextPage({ ...source, loadHistory }, 4, 5, signal),
  ).toBeNull();
});
it("attaches exact rolling dates to earlier balance choices", async () => {
  const rolling: ContextSource = {
    ...source,
    overview: {
      ...olderBook,
      selectedGranularity: "rolling",
      selectedMonth: 2,
      periodDateRange: { from: "2025-04-01", to: "2026-03-31" },
    },
    view: { metric: "netWorth", scope: "total" },
    loadHistory: async () => ({
      ...page,
      points: [
        {
          ...page.points[0],
          periodValue: "12m-2022-03",
          periodEndDate: "2022-03-31",
        },
      ],
    }),
  };
  expect(await readContextPage(rolling, 4, 5, signal)).toMatchObject([
    { periodStartDate: "2021-04-01", periodLabel: "Mar 31, 2022" },
  ]);
});
it("discards an obsolete response even when a loader ignores abort", async () => {
  const controller = new AbortController();
  const loadHistory = async () => {
    controller.abort();
    return page;
  };
  await expect(
    readContextPage({ ...source, loadHistory }, 4, 5, controller.signal),
  ).rejects.toMatchObject({ name: "AbortError" });
});
