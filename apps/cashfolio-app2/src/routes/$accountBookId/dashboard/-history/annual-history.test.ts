import { Temporal } from "@/shared/temporal";
import { afterEach, expect, it, vi } from "vitest";
import {
  harness,
  renderHook,
} from "@/components/hierarchy-organize/organizer-test-hook-harness";
import { deferred } from "@/server/test-support/deferred";
import { ResourceLimitError } from "@/shared/resources/resource-error";
import {
  historyBatch,
  olderBook,
  loadWithPriorMonths,
} from "./card.story-fixtures";
import { annualFixture } from "./annual-history.test-support";
import { matchesAnnualHistory, loadAnnualHistory } from "./annual-history";
import { useHistoryView } from "./use-history-view";
import type { LoadReportHistory } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

vi.mock("react", async () => {
  const { reactHooksMock } =
    await import("@/components/hierarchy-organize/organizer-test-hook-harness");
  return {
    ...reactHooksMock,
    useMemo: (create: () => unknown, deps: unknown[]) => {
      const memo = reactHooksMock.useCallback(create, deps);
      if (memo === create) harness.slots[harness.cursor] = create();
      return harness.slots[harness.cursor++];
    },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/hooks/use-report-labels", () => ({
  useHistoryScopeLabels: (options: unknown) => options,
}));
afterEach(() => {
  harness.cleanups.forEach((clean) => clean());
  harness.cleanups.length = 0;
  harness.slots.length = 0;
});

const render = (
  overview: ReturnType<typeof annualFixture>["overview"],
  loadHistory: LoadReportHistory,
) =>
  renderHook(() =>
    useHistoryView(
      { overview, loadHistory, accountBookId: "book", locale: "en-US" },
      "off",
    ),
  );
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

it.each([3, 5, 10, 2, 1, 0] as const)(
  "requests just the resolved %i years, without prior windows",
  async (count) => {
    const { overview, batch } = annualFixture(
      count,
      count === 10 || count === 3 ? count : 5,
    );
    const load = vi.fn<LoadReportHistory>(async () => batch);
    render(overview, load);
    await settle();
    if (!count) return expect(load).not.toHaveBeenCalled();
    const view = render(overview, load);
    expect(view.request.data).toBe(batch);
    expect(view.yearly).toBe(true);
    expect(view.bookComparison.loading).toBe(false);
    view.onChange({ metric: "expenses", scope: "total" });
    render(overview, load);
    expect(load.mock.calls.map(([{ data }]) => data)).toEqual([
      {
        accountBookId: "book",
        locale: "en-US",
        annualReport: true,
        overviewRevision: overview.bookRevision,
        granularity: "year",
        before: "2026",
        pageSize: count,
      },
    ]);
  },
);

it("keeps actuals but cancels comparisons when switching them off", async () => {
  const overview = {
    ...olderBook,
    periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
  };
  const actuals = { ...historyBatch, points: historyBatch.points.slice(0, 2) };
  const late = deferred<ReportHistoryBatch>();
  const load = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.before === "2026-03" ? actuals : late.promise,
  );
  function view(allowExtras: boolean) {
    return renderHook(() =>
      useHistoryView(
        { overview, loadHistory: load, accountBookId: "book", locale: "en-US" },
        allowExtras ? "previous" : "off",
      ),
    );
  }
  view(false);
  await settle();
  expect(view(false).request.data).toBe(actuals);
  expect(load).toHaveBeenCalledTimes(1);
  expect(load.mock.calls[0][0].data.includeValuation).toBe(true);
  view(true);
  const pending = load.mock.calls.slice(1).map(([request]) => request);
  expect(
    pending.map(({ data }) => data.before ?? data.comparisonPeriod),
  ).toEqual(["2026"]);
  expect(view(false).comparison).toBeUndefined();
  expect(pending[0].data.includeValuation).toBe(true);
  expect(pending.every(({ signal }) => signal.aborted)).toBe(true);
  late.resolve({ ...historyBatch, revision: "outdated" });
  await settle();
  const restored = view(false);
  expect(restored.years).toBeUndefined();
  expect(restored.bookComparison.data).toBeUndefined();
  expect(restored.request.data).toBe(actuals);
  expect(load).toHaveBeenCalledTimes(2);
  view(true);
  expect(load).toHaveBeenCalledTimes(3);
  expect(load.mock.calls.at(-1)?.[0].data.comparisonPeriod).toBe("2026");
});

it("ignores superseded scoped replies, source changes and navigation", async () => {
  const { overview, batch } = annualFixture();
  const late = deferred<ReportHistoryBatch>();
  const load = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.expenseScope ? late.promise : batch,
  );
  const view = () => render(overview, load);
  view();
  await settle();
  view().onChange({ metric: "expenses", scope: "account:groceries" });
  expect(view().request.loading).toBe(true);
  expect(load.mock.calls[1][0].data).toMatchObject({
    scopedMetric: "expenses",
    expenseScope: "account:groceries",
    before: "2026",
    pageSize: 5,
  });
  view().onChange({ metric: "netWorth", scope: "total" });
  expect(view().request.data).toBe(batch);
  expect(load.mock.calls[1][0].signal.aborted).toBe(true);
  late.resolve({ ...batch, revision: "old" });
  await settle();
  expect(view().request.data).toBe(batch);

  const pending = deferred<ReportHistoryBatch>();
  const next = annualFixture(2);
  const source = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.pageSize === 5 ? pending.promise : next.batch,
  );
  expect(render(overview, source).request.data).toBeUndefined();
  render(next.overview, source);
  await settle();
  expect(source.mock.calls[0][0].signal.aborted).toBe(true);
  pending.resolve(batch);
  await settle();
  expect(render(next.overview, source).request.data).toBe(next.batch);
});

it("retries an isolated failure and signals reload on a concurrent edit", async () => {
  const { overview, batch } = annualFixture();
  const load = vi
    .fn<LoadReportHistory>(async () => batch)
    .mockRejectedValueOnce(new Error("offline"))
    .mockRejectedValueOnce(
      new ResourceLimitError("edited", 409, 0, "history_revision_changed"),
    );
  const view = () => render(overview, load);
  view();
  await settle();
  expect(view().request.error).toBe("reports:historyFailed");
  view().request.retry();
  expect(view().request.loading).toBe(true);
  await settle();
  expect(view().request.data).toBeNull();
  expect(view().request.error).toBeUndefined();
});

it("rejects mixed snapshots, absent or echoed scopes, truncated and shifted years", () => {
  const { overview, batch } = annualFixture();
  expect(
    matchesAnnualHistory(overview, {
      ...batch,
      points: batch.points.map((point) => ({
        ...point,
        periodEndDate: point.periodEndDate.slice(0, 10),
      })),
    }),
  ).toBe(true);
  const scoped = {
    ...batch,
    scopeSelection: {
      ...batch.scopeSelection,
      expenses: "account:groceries" as const,
    },
  };
  expect(
    matchesAnnualHistory(overview, scoped, "expenses", "account:groceries"),
  ).toBe(true);
  expect(matchesAnnualHistory(overview, scoped, "expenses", "group:food")).toBe(
    false,
  );
  expect(
    matchesAnnualHistory(
      overview,
      { ...scoped, scopeOptions: { ...batch.scopeOptions, expenses: [] } },
      "expenses",
      "account:groceries",
    ),
  ).toBe(false);
  for (const change of [
    { revision: "other" },
    { referenceCurrency: "USD" },
    scoped,
    { points: batch.points.slice(1) },
    { points: batch.points.toReversed() },
    ...[
      { periodEndDate: "2021-12-30" },
      { periodEndDate: "2021-12-31-invalid" },
      { periodEndDate: "2021-12-31T23:30:00-02:00" },
      { incomplete: { balances: true, flows: false } },
    ].map((patch) => ({
      points: [{ ...batch.points[0], ...patch }, ...batch.points.slice(1)],
    })),
  ])
    expect(matchesAnnualHistory(overview, { ...batch, ...change })).toBe(false);
});

it("requests bounded monthly pages and preserves both partial edges and inactive months", async () => {
  const { overview, batch } = annualFixture();
  const from = "2024-12-15",
    to = "2026-08-12";
  const range = {
    ...overview,
    periodDateRange: { from, to },
    multiYear: {
      rangeUnit: "months" as const,
      yearCount: 3,
      monthCount: 0,
      pin: "months_" + from + "_" + to,
      partialYears: true,
    },
  };
  const points = Array.from({ length: 21 }, (_, i) => {
    const start = Temporal.PlainDate.from("2024-12-01").add({ months: i });
    return {
      ...batch.points[0],
      periodValue: start.toPlainYearMonth().toString(),
      periodStartDate: i === 0 ? from : start.toString(),
      periodEndDate:
        i === 20 ? to : start.with({ day: start.daysInMonth }).toString(),
    };
  });
  const read = vi.fn(async ({ before }: { before: string }) =>
    before === "2026-09"
      ? { ...batch, points: points.slice(1), nextBefore: "2025-01" }
      : { ...batch, points: points.slice(0, 1) },
  );
  const result = await loadAnnualHistory(range, read);
  expect(read.mock.calls.map(([params]) => params)).toMatchObject([
    {
      granularity: "month",
      before: "2026-09",
      pageSize: 20,
      lifetimePeriod: "all-time_" + from + "_" + to,
    },
    { before: "2025-01", pageSize: 1 },
  ]);
  expect(result?.points).toEqual(points);
});

it("shares pending previous-period data with Yearly History without blocking actuals", async () => {
  const overview = {
    ...olderBook,
    periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
  };
  const actuals = { ...historyBatch, points: historyBatch.points.slice(0, 2) };
  const pending = deferred<ReportHistoryBatch>();
  const loadHistory = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.comparisonPeriod ? pending.promise : actuals,
  );
  const view = () =>
    renderHook(() =>
      useHistoryView(
        { overview, loadHistory, accountBookId: "book", locale: "en-US" },
        "previous",
      ),
    );
  view().setYearly(true);
  await settle();
  const result = view();
  expect(result.yearly).toBe(true);
  expect(result.request.data).toBe(actuals);
  expect(result.bookComparison.loading).toBe(true);
  expect(result.years).toBe(result.bookComparison);
  expect(result.comparison?.request).toBe(result.bookComparison);
  pending.resolve(historyBatch);
  await settle();
});

it("cancels superseded comparison reads without losing annual actuals", async () => {
  const { overview, batch } = annualFixture(3, 3);
  const pending = deferred<ReportHistoryBatch>();
  const selected = {
    ...batch,
    points: [
      {
        ...batch.points[0],
        periodValue: "3y-2023",
        periodEndDate: "2023-12-31",
      },
    ],
  };
  const loadHistory = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.comparisonMode === "lastYear"
      ? pending.promise
      : data.comparisonMode
        ? selected
        : batch,
  );
  const view = (mode: "lastYear" | "years_2021-01-01_2023-12-31") =>
    renderHook(() =>
      useHistoryView(
        { overview, loadHistory, accountBookId: "book", locale: "en-US" },
        mode,
      ),
    );
  view("lastYear");
  await settle();
  const next = "years_2021-01-01_2023-12-31";
  expect(view(next).request.data).toBe(batch);
  expect(
    loadHistory.mock.calls.find(
      ([{ data }]) => data.comparisonMode === "lastYear",
    )?.[0].signal.aborted,
  ).toBe(true);
  pending.resolve(batch);
  await settle();
  expect(view(next).bookComparison.data).toBe(selected);
  expect(loadHistory).toHaveBeenCalledTimes(3);
});

it("loads earlier years only for rolling and drops them when switching to balances", async () => {
  const { overview, batch } = annualFixture();
  const load = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.lifetimePeriod
      ? {
          ...batch,
          points: batch.points.slice(0, 4).map((point, index) => ({
            ...point,
            periodValue: String(2017 + index),
            periodStartDate: `${2017 + index}-01-01`,
            periodEndDate: `${2017 + index}-12-31`,
          })),
        }
      : batch,
  );
  render(overview, load);
  await settle();
  render(overview, load).lines!.setCumulative(true);
  const view = render(overview, load);
  expect(view.lines?.cumulative).toBe(true);
  expect(load).toHaveBeenCalledTimes(1);
  view.lines!.setRolling(true);
  render(overview, load);
  await settle();
  const active = render(overview, load);
  expect(active.lines?.prior.data?.points).toHaveLength(4);
  expect(active.request.data).toBe(batch);
  expect(load.mock.calls[1][0].data).toMatchObject({
    lifetimePeriod: "all-time_2017-01-01_2020-12-31",
    before: "2021",
    pageSize: 4,
    annualReport: true,
  });
  active.onChange({ metric: "netWorth", scope: "total" });
  expect(render(overview, load).lines).toBeUndefined();
  expect(load).toHaveBeenCalledTimes(2);
});

it("keeps monthly actuals when a rolling request fails, retries and rejects stale data", async () => {
  const load = vi.fn<LoadReportHistory>(async (request) => {
    const { data } = request;
    if (data.before === "2026-01") throw new Error("offline");
    return loadWithPriorMonths(request);
  });
  const view = () =>
    renderHook(() =>
      useHistoryView(
        {
          overview: olderBook,
          loadHistory: load,
          accountBookId: "book",
          locale: "en-US",
        },
        "off",
      ),
    );
  view();
  await settle();
  view().lines!.setRolling(true);
  view();
  await settle();
  const failed = view();
  expect(failed.lines?.prior.error).toBe("reports:historyRollingFailed");
  expect(failed.request.data?.points).toHaveLength(3);
  expect(load.mock.calls[1][0].data).toMatchObject({
    before: "2026-01",
    pageSize: 11,
  });
  load.mockResolvedValueOnce({ ...historyBatch, revision: "stale" });
  failed.lines!.prior.retry();
  view();
  await settle();
  expect(view().lines?.prior.data).toBeNull();
  view().setYearly(true);
  expect(view().lines).toBeUndefined();
});

it("keeps scoped Yearly bars while comparing with an inactive earlier year", async () => {
  const manual = "years_2022-01-01_2022-12-31";
  const loadHistory = vi.fn<LoadReportHistory>(async (request) => {
    const batch = await loadWithPriorMonths(request);
    if (!request.data.comparisonMode) return batch;
    return {
      ...batch,
      points: [
        {
          ...batch.points[0],
          periodValue: "2022",
          periodEndDate: "2022-03-27",
          expenses: request.data.expenseScope ? 0 : 900,
        },
      ],
    };
  });
  const view = (mode: "off" | typeof manual) =>
    renderHook(() =>
      useHistoryView(
        {
          overview: olderBook,
          loadHistory,
          accountBookId: "book",
          locale: "en-US",
        },
        mode,
      ),
    );
  view("off");
  await settle();
  const initial = view("off");
  initial.onChange({ metric: "expenses", scope: "account:groceries" });
  initial.setYearly(true);
  view("off");
  await settle();
  const bars = view("off").years?.data;
  expect(bars?.points.map((p) => p.expenses)).toEqual([300, 400, 500]);
  view(manual);
  await settle();
  const compared = view(manual);
  expect(compared.comparison?.scoped).toBe(true);
  expect(compared.comparison?.request.data?.points[0].expenses).toBe(0);
  expect(compared.bookComparison.data?.points[0].expenses).toBe(900);
  expect(compared.years?.data).toBe(bars);
  expect(view("off").years?.data).toBe(bars);
  expect(loadHistory).toHaveBeenCalledTimes(4);
});
