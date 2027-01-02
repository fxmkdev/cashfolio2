import { sameHistorySnapshot } from "./annual-history";
import { combinePoints } from "./metric-comparison";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import { resourceFailure } from "@/shared/resources/resource-error";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import type { ReportHistoryBatch } from "./monthly-history";
import {
  matchesScope,
  scopeKeys,
  type HistoryRequestProps,
} from "./use-report-history";
import { lifetimePin } from "@/shared/reporting/lifetime-period";
import { REPORT_HISTORY_YEARS } from "@/shared/reporting/history-window-policy";
import type { Calendar, Dates } from "./chart-range";

export type ContextSource = HistoryRequestProps & {
  breakdown?: boolean;
  base: ReportHistoryBatch;
  view: HistoryViewSelection;
};

type Point = ReportHistoryBatch["points"][number];

export function calendarPoints(calendar: Calendar, points: Point[]) {
  const cache = new Map<number, Point>();
  for (const point of points) {
    const i = calendar.index(point.periodEndDate.slice(0, 10));
    const dates = calendar.span(i, i);
    if (
      point.periodValue === calendar.key(i) &&
      point.periodEndDate.slice(0, 10) === dates.to &&
      (!point.periodStartDate ||
        point.periodStartDate.slice(0, 10) === dates.from)
    )
      cache.set(i, point);
  }
  return cache;
}

// Start with the newest missing run. Never read intervening history on a jump.
export function missingPage(
  calendar: Calendar,
  cache: Map<number, Point>,
  dates: Dates,
) {
  const first = calendar.index(dates.from);
  let last = calendar.index(dates.to);
  while (last >= first && cache.has(last)) last--;
  if (last < first) return;
  const limit =
    calendar.unit === "years" || calendar.key(first) < "1000"
      ? REPORT_HISTORY_YEARS
      : 24;
  let left = last;
  while (left > first && last - left + 1 < limit && !cache.has(left - 1))
    left--;
  return { left, last };
}

export async function readContextPage(
  source: ContextSource,
  calendar: Calendar,
  page: { left: number; last: number },
  signal: AbortSignal,
  exact?: Dates,
) {
  const metrics = source.base.metrics;
  if (!metrics) return readSinglePage(source, calendar, page, signal, exact);
  // Totals share one response. Each selected category or account has its own.
  const read = (view: HistoryViewSelection) =>
    readSinglePage({ ...source, view }, calendar, page, signal, exact);
  const totals = metrics.find(
    (item) => item.available && item.scope === "total",
  );
  const shared = totals && read(totals);
  const batches = await Promise.all(
    metrics.map((item) =>
      !item.available
        ? undefined
        : item.scope === "total"
          ? shared
          : read(item),
    ),
  );
  if (batches.some((batch) => batch === null)) return null;
  return combinePoints(
    metrics,
    batches.map((batch) => batch ?? undefined),
  );
}

async function readSinglePage(
  {
    overview,
    locale,
    loadHistory,
    accountBookId,
    base,
    view,
    breakdown,
  }: ContextSource,
  calendar: Calendar,
  { left, last }: { left: number; last: number },
  signal: AbortSignal,
  exact?: Dates,
) {
  if (!loadHistory || !overview.bookRevision) return null;
  const metric =
    isHistoryScopedMetric(view.metric) && (breakdown || view.scope !== "total")
      ? view.metric
      : undefined;
  const { from, to } = exact ?? calendar.span(left, last);
  const yearly = calendar.unit === "years";
  const pin = !!exact || yearly || from < "1000";
  const pageSize = last - left + 1;
  const before = calendar.key(last + 1);
  let batch: ReportHistoryBatch;
  try {
    batch = await loadHistory({
      data: {
        accountBookId,
        locale,
        pageSize,
        ...(breakdown && { breakdown: true }),
        granularity: yearly ? "year" : "month",
        ...(pin
          ? {
              annualReport: true,
              overviewRevision: overview.bookRevision,
              before,
              lifetimePeriod: lifetimePin("all-time", from, to),
            }
          : {
              includeValuation: true,
              ...(before <= overview.currentMonthValue && { before }),
            }),
        ...(metric && {
          scopedMetric: metric,
          [scopeKeys[metric]]: view.scope,
        }),
      },
      signal,
      fetch: fetchWithResourceErrors,
    });
  } catch (error) {
    if (resourceFailure(error)?.code === "history_revision_changed")
      return null;
    throw error;
  }
  signal.throwIfAborted();
  if (
    batch.revision !== overview.bookRevision ||
    batch.referenceCurrency !== overview.referenceCurrency ||
    !sameHistorySnapshot(base, batch) ||
    !matchesScope(batch, metric, view.scope) ||
    batch.points.length !== pageSize ||
    (pin && batch.nextBefore !== undefined) ||
    !batch.points.every((p, j) => {
      const i = left + j;
      const dates = calendar.span(i, i);
      if (exact && i === left) dates.from = exact.from;
      if (exact && i === last) dates.to = exact.to;
      return (
        (!breakdown ||
          (p.children &&
            p.children.every(
              (c) => (c.option.parentValue ?? "total") === view.scope,
            ))) &&
        p.periodValue === calendar.key(i) &&
        p.periodEndDate.slice(0, 10) === dates.to &&
        (p.periodStartDate
          ? p.periodStartDate.slice(0, 10) === dates.from
          : !pin) &&
        (!p.incomplete || !!p.valuation)
      );
    })
  )
    return null;
  return batch.points;
}
