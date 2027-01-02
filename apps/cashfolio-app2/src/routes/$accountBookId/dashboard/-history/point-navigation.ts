import type { PeriodHistoryPoint } from "@/server/period-history";
import type { TimelinePoint } from "./metric-comparison";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { UserLocale } from "@/user-locale";
import type {
  HistoryViewSelection,
  HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import type { HistoryAccountDrillTarget } from "@/shared/reporting/history-account-drilldown";
import { rangeValue } from "@/shared/reporting/calendar-range";
import { lifetimePin } from "@/shared/reporting/lifetime-period";
import {
  parseExplicitPeriodSelection,
  getExplicitPeriodDateRange,
} from "@/shared/reporting/period";
import { Temporal } from "@/shared/temporal";
import { toUtcPlainDate } from "@/shared/temporal-adapters";

export type ReportSelection = HistoryViewSelection & {
  categories?: {
    path: HistoryScopeOption[];
    snapshot: string;
    breakdown: boolean;
  };
};

export type HistoryReturn = {
  lookback?: import("./chart-range").Lookback;
  viewport?: import("./chart-range").Viewport;
  view: ReportSelection;
  yearly: boolean;
  period: string;
  // An expanded chart has no meaningful picker position in the report.
  offset: number | null;
};

export type HistoryNavigation = {
  restoreKey?: string;
  restore?: HistoryReturn;
  discard?: () => void;
  open: (source: HistoryReturn, target?: HistoryAccountDrillTarget) => void;
};

export type HistoryCoverage = {
  periodDateRange: { from: string; to: string };
  minBookingDate: string;
};

function pointLabels(locale: string) {
  const year = { timeZone: "UTC", year: "numeric" } as const;
  const years = new Intl.DateTimeFormat(locale, year);
  const months = new Intl.DateTimeFormat(locale, { ...year, month: "long" });
  const rolling = new Intl.DateTimeFormat(locale, { ...year, month: "short" });
  const days = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  });
  return ({
    from,
    to,
    period,
  }: NonNullable<ReturnType<typeof historyPointPeriod>>) => {
    const start = new Date(from);
    const end = new Date(to);
    const first = toUtcPlainDate(start);
    const last = toUtcPlainDate(end);
    let label: string;
    if (
      first.dayOfYear === 1 &&
      last.dayOfYear === last.daysInYear &&
      first.year === last.year
    )
      label = years.format(end);
    else if (
      first.day === 1 &&
      last.day === last.daysInMonth &&
      first.toPlainYearMonth().equals(last.toPlainYearMonth())
    )
      label = months.format(end);
    else if (period.startsWith("12m-")) label = rolling.formatRange(start, end);
    else label = days.formatRange(start, end);
    return { label, close: days.format(end) };
  };
}

// AG Charts groups shared tooltip rows by their exact heading.
export function reportOverlap(
  point: PeriodHistoryPoint,
  coverage: HistoryCoverage,
  locale: string,
) {
  const actual = historyPointPeriod(point, coverage);
  if (!actual) return;
  const start = coverage.periodDateRange.from.slice(0, 10);
  const end = coverage.periodDateRange.to.slice(0, 10);
  const from = actual.from > start ? actual.from : start;
  const to = actual.to < end ? actual.to : end;
  if (from > to || (from === actual.from && to === actual.to)) return;
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  }).formatRange(new Date(from), new Date(to));
}

export function monthlyHeading(coverage: HistoryCoverage, locale: string) {
  const labels = pointLabels(locale);
  return (point: PeriodHistoryPoint) => {
    const month = historyPointPeriod(point, coverage);
    return month ? labels(month).label : point.periodLabel;
  };
}

// Pricing evidence is sparse. An absent key means this metric is fully
// valued, even if another flow or balance is incomplete.
export function historyPointIssue(
  point: PeriodHistoryPoint,
  metric: HistoryMetric,
) {
  if (point.valuation) return point.valuation[metric];
  const kind = isAreaHistoryMetric(metric) ? "balances" : "flows";
  return point.incomplete?.[kind] ? ("partial" as const) : undefined;
}

export function historyPointChoices(
  points: TimelinePoint[],
  overview: HistoryCoverage,
  metric: HistoryMetric,
  locale: UserLocale,
) {
  const labels = pointLabels(locale);
  return points.flatMap((point) => {
    const issue = historyPointIssue(point, metric);
    if (
      point.valuesBySeries
        ? !point.valuesBySeries.some(
            (value) => value && value.issue !== "unavailable",
          )
        : issue === "unavailable"
    )
      return [];
    const range = historyPointPeriod(point, overview);
    if (!range) return [];
    return [
      {
        ...range,
        value: point.periodValue,
        ...labels(range),
        overlap: reportOverlap(point, overview, locale),
        amount: point[metric],
        issue,
      },
    ];
  });
}

export type HistoryChoice = ReturnType<typeof historyPointChoices>[number];

// The label and periodValue can both describe a whole year even for YTD.
// Earlier months in a single-month report also predate the report itself.
export function historyPointPeriod(
  point: Pick<
    PeriodHistoryPoint,
    "periodValue" | "periodStartDate" | "periodEndDate"
  >,
  overview: HistoryCoverage,
) {
  const selection = parseExplicitPeriodSelection(point.periodValue);
  const opening = overview.minBookingDate.slice(0, 10);
  const to = point.periodEndDate.slice(0, 10);
  const start = point.periodStartDate?.slice(0, 10);
  let from: string;
  let period: string;
  if (selection && selection.granularity !== "multi-year") {
    const range = getExplicitPeriodDateRange(selection);
    const first = range.from.toISOString().slice(0, 10);
    const last = toUtcPlainDate(range.toExclusive)
      .subtract({ days: 1 })
      .toString();
    from = start ?? first;
    if (from < opening) from = opening;
    if (from < first || to > last || from > to) return;
    period =
      from === first && to === last
        ? selection.value
        : rangeValue(
            selection.granularity === "year" ? "years" : "months",
            Temporal.PlainDate.from(from),
            Temporal.PlainDate.from(to),
          );
  } else {
    // Lifetime History extends before the first supported calendar year.
    if (
      !start ||
      start >= "1000-01-01" ||
      start < opening ||
      start > to ||
      (point.periodValue !== start.slice(0, 4) &&
        point.periodValue !== start.slice(0, 7))
    )
      return;
    from = start;
    period = lifetimePin("all-time", from, to);
  }
  const reportStart = overview.periodDateRange.from.slice(0, 10);
  return {
    from,
    to,
    period,
    current:
      from === (opening > reportStart ? opening : reportStart) &&
      to === overview.periodDateRange.to.slice(0, 10),
  };
}
