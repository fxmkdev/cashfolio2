import {
  moneyAdd,
  moneyDivide,
  moneySum,
  toMoney,
  toMoneyNumber,
} from "@/shared/money";
import {
  resolveCalendarRange,
  startOfUnit,
  type RangeUnit,
} from "@/shared/reporting/calendar-range";
import {
  isAreaHistoryMetric,
  rollingWindowSize,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { HistoryScopeSelection } from "@/shared/reporting/history-scope";
import type { ConversionIssue } from "@/shared/reporting/period-display";
import { Temporal } from "@/shared/temporal";
import type { PeriodHistoryPoint } from "@/server/period-history";
import { monthlySeries } from "./annual-history";
import type { HistoryRequestProps } from "./use-report-history";

type Overview = HistoryRequestProps["overview"];
export type LineSelection = {
  rolling: boolean;
  cumulative: boolean;
  scope?: HistoryScopeSelection;
  // Exact report contributions, which can differ from the plotted calendar periods.
  contributions?: PeriodHistoryPoint[];
};

function firstFullUnit(date: string, unit: RangeUnit) {
  const day = Temporal.PlainDate.from(date.slice(0, 10));
  const start = startOfUnit(day, unit);
  return day.equals(start) ? start : start.add({ [unit]: 1 });
}

function rollingCalendar(overview: Overview) {
  const monthly = !overview.multiYear || monthlySeries(overview);
  const unit = monthly ? "months" : "years";
  const opening = firstFullUnit(overview.minBookingDate, unit);
  const first = firstFullUnit(overview.periodDateRange.from, unit);
  const size = rollingWindowSize(monthly ? "month" : "year");
  return { unit, opening, first, size } as const;
}

// A clipped first bar stays visible, but a later window may need the whole unit.
export function rollingHistoryRange(overview: Overview) {
  const { unit, opening, first, size } = rollingCalendar(overview);
  const compare = Temporal.PlainDate.compare;
  const end = Temporal.PlainDate.from(
    overview.periodDateRange.to.slice(0, 10),
  ).add({ days: 1 });
  if (compare(first.add({ [unit]: 1 }), end) > 0) return;
  const earliest = first.subtract({ [unit]: size - 1 });
  const from = compare(opening, earliest) > 0 ? opening : earliest;
  if (compare(from, first) >= 0) return;
  const to = first.subtract({ days: 1 });
  const periodDateRange = { from: from.toString(), to: to.toString() };
  // A visible month in 1000 can need a prefix in 0999. The ordinary
  // month reader accepts years from 1000, so pin the entire prefix.
  if (!overview.multiYear && from.year >= 1000)
    return { ...overview, periodDateRange };
  const { multiYear } = resolveCalendarRange({ rangeUnit: unit, from, to });
  return { ...overview, periodDateRange, multiYear };
}

type LinePoint = { value: number; issue: ConversionIssue | undefined };

function linePoint(
  point: PeriodHistoryPoint,
  metric: HistoryMetric,
  reportIssue?: ConversionIssue,
): LinePoint {
  // Only fall back to report pricing for older points without metric details.
  // The report status never applies to the earlier rolling history.
  const issue = point.valuation
    ? point.valuation[metric]
    : point.incomplete?.flows
      ? (reportIssue ?? "partial")
      : undefined;
  return { value: point[metric], issue };
}

function rollingAverage(complete: LinePoint[], count: number) {
  // A short window is valid only at the known start of the book.
  if (complete.length < count) return;
  const window = complete.slice(-count);
  const issues = window.map((item) => item.issue);
  const issue: ConversionIssue | undefined = issues.includes("unavailable")
    ? "unavailable"
    : issues.includes("partial")
      ? "partial"
      : undefined;
  return {
    count,
    issue,
    value:
      issue === "unavailable"
        ? null
        : toMoneyNumber(
            moneyDivide(moneySum(window.map((item) => item.value)), count),
          ),
  };
}

export function historyLines(
  overview: Overview,
  metric: HistoryMetric,
  points: PeriodHistoryPoint[],
  prior: PeriodHistoryPoint[],
  selection: LineSelection,
) {
  const { unit, opening, first, size } = rollingCalendar(overview);
  const reportIssue =
    !overview.multiYear && !isAreaHistoryMetric(metric)
      ? (overview.flowValuation ?? overview.historyFlowValuation)?.[metric]?.[
          selection.scope ?? "total"
        ]
      : undefined;
  const complete = prior.map((point) => linePoint(point, metric));
  const totals = new Map<
    string,
    { value: number | null; issue: ConversionIssue | undefined }
  >();
  let running = toMoney(0);
  let runningIssue: ConversionIssue | undefined;
  for (const point of selection.cumulative
    ? (selection.contributions ?? points)
    : []) {
    const current = linePoint(point, metric, reportIssue);
    const { issue } = current;
    if (issue === "unavailable" || !runningIssue) runningIssue = issue;
    running = moneyAdd(running, current.value);
    totals.set(point.periodEndDate.slice(0, unit === "months" ? 7 : 4), {
      value: runningIssue === "unavailable" ? null : toMoneyNumber(running),
      issue: runningIssue,
    });
  }
  return points.map((point) => {
    const current = linePoint(point, metric, reportIssue);
    const cumulative = totals.get(
      point.periodEndDate.slice(0, unit === "months" ? 7 : 4),
    );
    if (!selection.rolling) return { cumulative, rolling: undefined };
    const end = Temporal.PlainDate.from(point.periodEndDate.slice(0, 10)).add({
      days: 1,
    });
    const start = end.subtract({ [unit]: 1 });
    if (
      !startOfUnit(end, unit).equals(end) ||
      Temporal.PlainDate.compare(start, first) < 0 ||
      Temporal.PlainDate.compare(start, opening) < 0
    )
      return { cumulative, rolling: undefined };
    complete.push(current);
    const count = Math.min(
      size,
      opening.until(end, { largestUnit: unit })[unit],
    );
    return { cumulative, rolling: rollingAverage(complete, count) };
  });
}
