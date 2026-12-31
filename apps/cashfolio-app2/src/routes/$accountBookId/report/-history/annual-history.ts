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

function formatYear(year: number) {
  return String(year).padStart(4, "0");
}

export function annualHistoryWindow(overview: Overview) {
  const end = toUtcPlainDate(new Date(overview.periodDateRange.to));
  return {
    granularity: "year" as const,
    annualReport: true as const,
    overviewRevision: overview.bookRevision,
    before: formatYear(end.year + 1),
    ...(overview.multiYear?.lifetime && {
      lifetimePeriod: overview.multiYear.pin,
    }),
    pageSize: Math.min(REPORT_HISTORY_YEARS, overview.multiYear!.yearCount),
  };
}

const scopedMetrics = [
  "income",
  "expenses",
  "cashFlow",
  "gainsLosses",
  "netWorth",
] as const;

function matchesPage(
  overview: Overview,
  batch: ReportHistoryBatch,
  before: number,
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
  return batch.points.every((point, index) => {
    const year = formatYear(before - size + index);
    const start = year + "-01-01",
      end = year + "-12-31";
    const close = end > last ? last : end;
    return (
      point.periodValue === year &&
      (multiYear?.lifetime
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
  const { from, to } = overview.periodDateRange;
  const before = Number(to.slice(0, 4)) + 1;
  const size = before - Number(from.slice(0, 4));
  return (
    size === overview.multiYear?.yearCount &&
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
) {
  let window = annualHistoryWindow(overview);
  let remaining = overview.multiYear!.yearCount;
  const pages: ReportHistoryBatch[] = [];
  while (remaining > 0) {
    const page = await read(window);
    const { before, pageSize } = window;
    if (!matchesPage(overview, page, Number(before), pageSize, metric, scope))
      return null;
    remaining -= pageSize;
    const next = remaining ? formatYear(Number(before) - pageSize) : undefined;
    if (overview.multiYear?.lifetime && page.nextBefore !== next) return null;
    const identity = pages[0]?.freshness;
    if (
      pages.length &&
      (identity?.userId !== page.freshness?.userId ||
        identity?.utcDay !== page.freshness?.utcDay ||
        identity?.publication !== page.freshness?.publication)
    )
      return null;
    pages.push(page);
    if (!page.nextBefore || !remaining) break;
    window = {
      ...window,
      before: page.nextBefore,
      pageSize: Math.min(remaining, REPORT_HISTORY_YEARS),
    };
  }
  if (!pages.length) return null;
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
  const display = buildPeriodDisplay(overview, "annualAverage");
  const { total, value, issue } = display.flow(metric, scope);
  return {
    balance: false,
    amount: value === null ? null : total,
    average: display.unit === "annualAverage" ? value : null,
    issue,
  };
}
