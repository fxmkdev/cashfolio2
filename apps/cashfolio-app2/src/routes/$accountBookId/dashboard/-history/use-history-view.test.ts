import { renderHook, settle } from "./history-hook.test-support";
import { expect, it, vi } from "vitest";
import { deferred } from "@/server/test-support/deferred";
import { ResourceLimitError } from "@/shared/resources/resource-error";
import {
  historyBatch,
  olderBook,
  loadWithPriorMonths,
} from "./card.story-fixtures";
import { annualFixture } from "./annual-history.test-support";
import { useHistoryView } from "./use-history-view";
import type { LoadReportHistory } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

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

it("accepts a group from an older window without treating the inactive report as a missing selection", async () => {
  const { overview, batch } = annualFixture(1, 3);
  const travel = {
    kind: "group",
    value: "group:travel",
    label: "Travel",
  } as const;
  const flights = {
    kind: "account",
    value: "account:flights",
    parentValue: travel.value,
    label: "Travel / Flights",
    treeLabel: "Flights",
  } as const;
  const load = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.expenseScope
      ? {
          ...batch,
          scopeSelection: {
            ...batch.scopeSelection,
            expenses: data.expenseScope,
          },
          points: batch.points.map((p) => ({ ...p, expenses: 0 })),
        }
      : batch,
  );
  render(overview, load);
  await settle();
  const initial = render(overview, load);
  initial.lines!.setRolling(true);
  initial.onChange({
    metric: "expenses",
    scope: travel.value,
    categories: { snapshot: initial.snapshot, path: [travel], breakdown: true },
  });
  render(overview, load);
  await settle();
  const selected = render(overview, load);
  expect(selected.request.data?.points[0].expenses).toBe(0);
  expect(selected.option).toEqual(travel);
  expect(selected.breakdown).toBe(true);
  expect(selected.lines).toBeUndefined();
  selected.onChange({
    metric: "expenses",
    scope: flights.value,
    categories: {
      snapshot: initial.snapshot,
      path: [travel, flights],
      breakdown: false,
    },
  });
  render(overview, load);
  await settle();
  const leaf = render(overview, load);
  expect(leaf.option).toEqual(flights);
  // The Metric picker submits only the metric and scope of the chosen parent.
  expect(leaf.pickerOptions.expenses).toContainEqual(travel);
  leaf.onPickerChange({ metric: "expenses", scope: travel.value });
  render(overview, load);
  await settle();
  const parent = render(overview, load);
  expect(parent.option).toEqual(travel);
  expect(parent.path).toEqual([travel]);
  expect(parent.breakdown).toBe(false);
  expect(parent.options.expenses).not.toContainEqual(travel);
  parent.onChange({ metric: "expenses", scope: "total" });
  const total = render(overview, load);
  expect(total.lines?.rolling).toBe(true);
  expect(total.breakdown).toBe(false);
  expect(total.pickerOptions.expenses).not.toContainEqual(travel);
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
  const bars = view("off").request.data;
  expect(bars?.points.map((p) => p.expenses)).toEqual([450, 0, 150]);
  view(manual);
  await settle();
  const compared = view(manual);
  expect(compared.comparison?.scoped).toBe(true);
  expect(compared.comparison?.request.data?.points[0].expenses).toBe(0);
  expect(compared.bookComparison.data?.points[0].expenses).toBe(900);
  expect(compared.request.data).toBe(bars);
  expect(view("off").request.data).toBe(bars);
  expect(loadHistory).toHaveBeenCalledTimes(4);
});

it("uses one totals batch for presets, leaves Compare With active and exits on an explicit selection", async () => {
  const load = vi.fn<LoadReportHistory>(async ({ data }) =>
    data.comparisonPeriod ? { ...historyBatch, points: [] } : historyBatch,
  );
  const read = () =>
    renderHook(() =>
      useHistoryView(
        {
          overview: olderBook,
          loadHistory: load,
          accountBookId: "book",
          locale: "en-US",
        },
        "previous",
      ),
    );
  read();
  await settle();
  const previous = read();
  previous.setMetrics([
    { metric: "income", scope: "total" },
    { metric: "expenses", scope: "total" },
    { metric: "savings", scope: "total" },
  ]);
  const view = read();
  expect(
    view.request.data?.points[0].valuesBySeries?.map((v) => v?.amount),
  ).toEqual([2500, 1500, 1000]);
  expect(view.bookComparison.data).toBe(previous.bookComparison.data);
  expect(load).toHaveBeenCalledTimes(2);
  view.onChange({ metric: "netWorth", scope: "total" });
  expect(read().selectedMetrics).toBeUndefined();
  expect(read().view.metric).toBe("netWorth");
});

it("keeps independent categories, flags absent scopes and restores them with the report", async () => {
  const groceries = {
    metric: "expenses",
    scope: "account:groceries",
    option: historyBatch.scopeOptions.expenses[1],
  } as const;
  const food = { metric: "expenses", scope: "group:food" } as const;
  let available = true;
  const load = vi.fn<LoadReportHistory>(async ({ data }) => ({
    ...historyBatch,
    scopeOptions: {
      ...historyBatch.scopeOptions,
      expenses: historyBatch.scopeOptions.expenses.slice(0, available ? 2 : 1),
    },
    scopeSelection: {
      ...historyBatch.scopeSelection,
      expenses: data.expenseScope ?? "total",
    },
    points: historyBatch.points.map((p) => ({
      ...p,
      expenses: data.expenseScope === food.scope ? 70 : 0,
    })),
  }));
  const other = { ...olderBook };
  render(olderBook, load);
  await settle();
  render(olderBook, load).onChange(groceries);
  render(olderBook, load);
  await settle();
  render(olderBook, load).setMetrics([groceries, food]);
  expect(render(olderBook, load).request.loading).toBe(true);
  await settle();
  const selected = render(olderBook, load);
  expect(load.mock.calls.map(([r]) => r.data.expenseScope)).toEqual([
    undefined,
    groceries.scope,
    food.scope,
  ]);
  expect(selected.request.data?.points[0].valuesBySeries).toMatchObject([
    { amount: 0 },
    { amount: 70 },
  ]);
  available = false;
  render(other, load);
  await settle();
  render(other, load);
  await settle();
  const missing = render(other, load);
  expect(missing.request.data?.metrics).toMatchObject([
    { available: false, option: groceries.option },
    { available: true },
  ]);
  expect(missing.request.data?.points[0].valuesBySeries?.[0]).toBeUndefined();
  available = true;
  render(olderBook, load);
  await settle();
  render(olderBook, load);
  await settle();
  const restored = render(olderBook, load);
  expect(restored.request.data?.metrics?.every((m) => m.available)).toBe(true);
  expect(restored.request.data?.points[0].valuesBySeries).toMatchObject([
    { amount: 0 },
    { amount: 70 },
  ]);
  restored.setMetrics(undefined);
  expect(render(olderBook, load).selectedMetrics).toBeUndefined();
  expect(render(olderBook, load).view.scope).toBe(groceries.scope);
});

it("uses annual report totals and closing balances in the comparison summary", async () => {
  const { overview, batch } = annualFixture();
  const load = vi.fn<LoadReportHistory>(async () => batch);
  render(overview, load);
  await settle();
  render(overview, load).setMetrics([
    { metric: "expenses", scope: "total" },
    { metric: "income", scope: "total" },
  ]);
  expect(
    render(overview, load).request.data?.metrics?.[0].summary?.amount,
  ).toBe(1200);
  render(overview, load).setMetrics([
    { metric: "assets", scope: "total" },
    { metric: "liabilities", scope: "total" },
  ]);
  expect(
    render(overview, load).request.data?.metrics?.map((m) => m.summary?.amount),
  ).toEqual([306000, 63700]);
  expect(load).toHaveBeenCalledTimes(1);
});
