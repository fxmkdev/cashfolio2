import { renderHook, settle } from "./history-hook.test-support";
import { expect, it, vi } from "vitest";
import { useTimelineLines } from "./use-timeline-lines";
import { useLookback } from "./use-lookback";
import { ResourceLimitError } from "@/shared/resources/resource-error";
import {
  historyBatch,
  olderBook,
  monthlyActuals,
  loadWithPriorMonths,
} from "./card.story-fixtures";
import { annualFixture } from "./annual-history.test-support";
import { useHistoryView } from "./use-history-view";
import type { LoadReportHistory } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

function withTimeline(
  overview: typeof olderBook | ReturnType<typeof annualFixture>["overview"],
  loadHistory: LoadReportHistory,
  base: ReportHistoryBatch,
) {
  return renderHook(() => {
    const props = {
      overview,
      loadHistory,
      accountBookId: "book",
      locale: "en-US" as const,
    };
    const view = useHistoryView(props, "off");
    const source = { ...props, base, view: view.view };
    const range = useLookback(source, view.yearly);
    const { prior } = useTimelineLines(
      source,
      range,
      view.lines,
      new Intl.NumberFormat("en-US"),
    );
    return { ...view, prior };
  });
}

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
  withTimeline(overview, load, batch);
  await settle();
  withTimeline(overview, load, batch).lines!.setCumulative(true);
  const view = withTimeline(overview, load, batch);
  expect(view.lines?.cumulative).toBe(true);
  expect(load).toHaveBeenCalledTimes(1);
  view.lines!.setRolling(true);
  withTimeline(overview, load, batch);
  await settle();
  const active = withTimeline(overview, load, batch);
  expect(active.prior.data?.points).toHaveLength(4);
  expect(active.request.data).toBe(batch);
  expect(load.mock.calls[1][0].data).toMatchObject({
    lifetimePeriod: "all-time_2017-01-01_2020-12-31",
    before: "2021",
    pageSize: 4,
    annualReport: true,
  });
  active.onChange({ metric: "netWorth", scope: "total" });
  expect(withTimeline(overview, load, batch).lines).toBeUndefined();
  expect(load).toHaveBeenCalledTimes(2);
});

it("keeps monthly actuals when a rolling request fails, retries and rejects stale data", async () => {
  const load = vi.fn<LoadReportHistory>(async (request) => {
    const { data } = request;
    if (data.before === "2026-01") throw new Error("offline");
    return loadWithPriorMonths(request);
  });
  const view = () => withTimeline(olderBook, load, historyBatch);
  view();
  await settle();
  view().lines!.setRolling(true);
  view();
  await settle();
  const failed = view();
  expect(failed.prior.error).toBe("reports:historyRollingFailed");
  expect(failed.request.data?.points).toHaveLength(3);
  expect(load.mock.calls[1][0].data).toMatchObject({
    before: "2026-01",
    pageSize: 11,
    includeValuation: true,
  });
  load.mockRejectedValueOnce(
    new ResourceLimitError("edited", 409, 0, "history_revision_changed"),
  );
  failed.prior.retry();
  view();
  await settle();
  expect(view().prior.data).toBeNull();
  expect(view().prior.error).toBeUndefined();
  expect(view().request.data?.points).toHaveLength(3);
  view().setYearly(true);
  expect(view().lines?.canAccumulate).toBe(false);
});

it("keeps the verified line inputs stable between pages of a longer request", async () => {
  const loadHistory = vi.fn<LoadReportHistory>(async ({ data }) =>
    monthlyActuals(data),
  );
  const source = {
    overview: { ...olderBook, maxDate: "2026-03-28" },
    accountBookId: "book",
    locale: "en-US" as const,
    view: { metric: "expenses" as const, scope: "total" as const },
    base: historyBatch,
    loadHistory,
  };
  const read = () => renderHook(() => useLookback(source, false, "All"));
  const report = read();
  await settle();
  read();
  const secondPage = read();
  expect(loadHistory).toHaveBeenCalledTimes(2);
  expect(secondPage.shown?.preset).toBe("Report");
  expect(secondPage.cache).toBe(report.cache);
  expect(secondPage.visible).toBe(report.visible);
});
