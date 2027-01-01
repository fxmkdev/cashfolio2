import { Temporal } from "@/shared/temporal";
import { lifetimePin } from "@/shared/reporting/lifetime-period";
import { calendarSpan } from "@/shared/reporting/calendar-range";
import { REPORT_HISTORY_YEARS } from "@/shared/reporting/history-window-policy";
import {
  createHistoryScopeOptionsWithTotal,
  sortGainLossScopeOptions,
} from "@/shared/reporting/history-scope-options";
import type { HistoryRequestProps } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";
import type {
  HistoryScopedMetric,
  HistoryScopeSelection,
  HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import { isAreaHistoryMetric } from "@/shared/reporting/history-metric";
import { buildPeriodDisplay } from "@/shared/reporting/period-display";
import { toUtcPlainDate } from "@/shared/temporal-adapters";

type Overview = HistoryRequestProps["overview"];

export function monthlySeries(overview: Overview) {
  return (
    !!overview.multiYear &&
    "rangeUnit" in overview.multiYear &&
    overview.multiYear.rangeUnit === "months"
  );
}

function historySpan(overview: Overview) {
  const { from, to } = overview.periodDateRange;
  const month = monthlySeries(overview);
  const unit = month ? "months" : "years";
  const span = calendarSpan(
    unit,
    toUtcPlainDate(new Date(from)),
    toUtcPlainDate(new Date(to)),
  );
  const key = (date: Temporal.PlainDate) =>
    date.toString().slice(0, month ? 7 : 4);
  return { count: span.count, before: key(span.end), key, unit, month };
}

export function annualHistoryWindow(overview: Overview) {
  const { from, to } = overview.periodDateRange;
  const { month, before, count } = historySpan(overview);
  const coverage = overview.multiYear!;
  // Bounded series use the same exact-date reader as lifetime reports.
  const pin = coverage.lifetime
    ? coverage.pin
    : "rangeUnit" in coverage
      ? lifetimePin("all-time", from.slice(0, 10), to.slice(0, 10))
      : undefined;
  return {
    granularity: month ? ("month" as const) : ("year" as const),
    annualReport: true as const,
    overviewRevision: overview.bookRevision,
    before,
    ...(pin && { lifetimePeriod: pin }),
    pageSize: Math.min(REPORT_HISTORY_YEARS, count),
  };
}

const scopedMetrics = [
  "income",
  "expenses",
  "cashFlow",
  "gainsLosses",
  "netWorth",
] as const;

export function sameHistorySnapshot(
  a: ReportHistoryBatch,
  b: ReportHistoryBatch,
) {
  return (
    a.revision === b.revision &&
    a.referenceCurrency === b.referenceCurrency &&
    a.freshness?.userId === b.freshness?.userId &&
    a.freshness?.utcDay === b.freshness?.utcDay &&
    a.freshness?.publication === b.freshness?.publication &&
    (!a.freshness || a.freshness.revision === a.revision) &&
    (!b.freshness || b.freshness.revision === b.revision)
  );
}

function matchesPage(
  overview: Overview,
  batch: ReportHistoryBatch,
  before: string,
  size: number,
  metric?: HistoryScopedMetric,
  scope?: HistoryScopeSelection,
) {
  const { periodDateRange, multiYear } = overview;
  const first = periodDateRange.from.slice(0, 10);
  const last = periodDateRange.to.slice(0, 10);
  if (
    !overview.bookRevision ||
    batch.revision !== overview.bookRevision ||
    (batch.freshness && batch.freshness.revision !== batch.revision) ||
    batch.referenceCurrency !== overview.referenceCurrency ||
    batch.points.length !== size ||
    !size ||
    !scopedMetrics.every(
      (key) => batch.scopeSelection[key] === (key === metric ? scope : "total"),
    )
  )
    return false;
  const { month, unit, key } = historySpan(overview);
  const cursor = Temporal.PlainDate.from(before + (month ? "-01" : "-01-01"));
  return batch.points.every((point, index) => {
    const day = cursor.subtract({ [unit]: size - index });
    const year = key(day);
    const start = day.toString(),
      end = day
        .add({ [unit]: 1 })
        .subtract({ days: 1 })
        .toString();
    const close = end > last ? last : end;
    return (
      point.periodValue === year &&
      (multiYear && "pin" in multiYear
        ? point.periodStartDate === (start < first ? first : start)
        : start >= first && end <= last) &&
      (point.periodEndDate === close ||
        point.periodEndDate === close + "T00:00:00.000Z") &&
      (!point.incomplete || !!point.valuation)
    );
  });
}

export function matchesAnnualHistory(
  overview: Overview,
  batch: ReportHistoryBatch,
  metric?: HistoryScopedMetric,
  scope?: HistoryScopeSelection,
) {
  const { before, count: size, month } = historySpan(overview);
  return (
    (month || size === overview.multiYear?.yearCount) &&
    matchesPage(overview, batch, before, size, metric, scope) &&
    (!metric ||
      batch.scopeOptions[metric].some((option) => option.value === scope))
  );
}

function mergePages(pages: ReportHistoryBatch[]) {
  if (pages.length === 1) return pages[0];
  const scopeOptions = { ...pages[0].scopeOptions };
  for (const key of scopedMetrics) {
    const options = pages.flatMap((page) => page.scopeOptions[key]);
    scopeOptions[key] =
      key === "gainsLosses"
        ? createHistoryScopeOptionsWithTotal(
            sortGainLossScopeOptions(options),
            { sort: "none" },
          )
        : createHistoryScopeOptionsWithTotal(options);
  }
  return {
    ...pages[0],
    scopeOptions,
    nextBefore: undefined,
    points: pages.toReversed().flatMap((page) => page.points),
  };
}

// Validate each page before following its cursor. A scope can be absent
// throughout a page, so check membership only after merging the whole range.
export async function loadAnnualHistory(
  overview: Overview,
  read: (
    window: ReturnType<typeof annualHistoryWindow>,
  ) => Promise<ReportHistoryBatch>,
  metric?: HistoryScopedMetric,
  scope?: HistoryScopeSelection,
  purpose: "actuals" | "rolling" = "actuals",
) {
  let window = annualHistoryWindow(overview);
  const { count, month, unit, key } = historySpan(overview);
  let remaining = count;
  const pages: ReportHistoryBatch[] = [];
  while (remaining > 0) {
    const page = await read(window);
    const { before, pageSize } = window;
    if (!matchesPage(overview, page, before, pageSize, metric, scope))
      return null;
    remaining -= pageSize;
    const next = remaining
      ? key(
          Temporal.PlainDate.from(before + (month ? "-01" : "-01-01")).subtract(
            { [unit]: pageSize },
          ),
        )
      : undefined;
    if (window.lifetimePeriod && page.nextBefore !== next) return null;
    if (pages.length && !sameHistorySnapshot(pages[0], page)) return null;
    pages.push(page);
    if (!page.nextBefore || !remaining) break;
    window = {
      ...window,
      before: page.nextBefore,
      pageSize: Math.min(remaining, REPORT_HISTORY_YEARS),
    };
  }
  if (!pages.length) return null;
  // A scoped series can have no activity anywhere in the earlier window.
  // The visible range already validated membership. Each page echoes the scope.
  if (purpose === "rolling" && !remaining) return mergePages(pages);
  const merged = mergePages(pages);
  return matchesAnnualHistory(overview, merged, metric, scope) ? merged : null;
}

export function annualSummary(
  overview: Overview,
  points: ReportHistoryBatch["points"],
  { metric, scope }: HistoryViewSelection,
) {
  const last = points[points.length - 1];
  if (isAreaHistoryMetric(metric)) {
    const issue = last.valuation?.[metric];
    return {
      balance: true,
      amount: issue === "unavailable" ? null : last[metric],
      average: null,
      issue,
    };
  }
  const averageUnit = monthlySeries(overview)
    ? "monthlyAverage"
    : "annualAverage";
  const display = buildPeriodDisplay(overview, averageUnit);
  const { total, value, issue } = display.flow(metric, scope);
  return {
    balance: false,
    amount: value === null ? null : total,
    average: display.unit === averageUnit ? value : null,
    issue,
  };
}
