import { afterEach, expect, it, vi } from "vitest";
import {
  harness,
  renderHook,
} from "@/components/hierarchy-organize/organizer-test-hook-harness";
import { deferred } from "@/server/test-support/deferred";
import { ResourceLimitError } from "@/shared/resources/resource-error";
import {
  historyBatch,
  loadWithPriorMonths,
  olderBook,
} from "./card.story-fixtures";
import { annualFixture } from "./annual-history.test-support";
import { matchesAnnualHistory } from "./annual-history";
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
      "average",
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

it("keeps the yearly chart's three prior years separate from a fixed comparison", async () => {
  const load = vi.fn<LoadReportHistory>(async (request) => {
    if (request.data.baselinePeriod)
      return {
        ...historyBatch,
        points: [
          {
            ...historyBatch.points[0],
            periodValue: "2022",
            periodEndDate: "2022-03-27",
          },
        ],
      };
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
        "2022",
      ),
    );
  view();
  await settle();
  view().setYearly(true);
  view();
  await settle();
  const yearly = view();
  expect(yearly.bookComparison.data?.points.map((p) => p.periodValue)).toEqual([
    "2022",
  ]);
  expect(yearly.extra.data?.points.map((p) => p.periodValue)).toEqual([
    "2023",
    "2024",
    "2025",
  ]);
});

it("keeps actuals but cancels and ignores earlier months and comparisons while averaging", async () => {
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
        "previous",
        allowExtras,
      ),
    );
  }
  view(false);
  await settle();
  expect(view(false).request.data).toBe(actuals);
  expect(load).toHaveBeenCalledTimes(1);
  view(true);
  const pending = load.mock.calls.slice(1).map(([request]) => request);
  expect(
    pending.map(({ data }) => data.before ?? data.comparisonPeriod),
  ).toEqual(["2026-01", "2026"]);
  view(false).setYearly(true);
  expect(view(false).yearly).toBe(true);
  expect(pending.every(({ signal }) => signal.aborted)).toBe(true);
  late.resolve({ ...historyBatch, revision: "outdated" });
  await settle();
  const restored = view(false);
  expect(restored.extra.data).toBeUndefined();
  expect(restored.bookComparison.data).toBeUndefined();
  expect(restored.request.data).toBe(actuals);
  expect(load).toHaveBeenCalledTimes(3);
  view(true);
  expect(load).toHaveBeenCalledTimes(4);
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
