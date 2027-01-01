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
  rollingWindowSize,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { ConversionIssue } from "@/shared/reporting/period-display";
import { Temporal } from "@/shared/temporal";
import type { PeriodHistoryPoint } from "@/server/period-history";
import { monthlySeries } from "./annual-history";
import type { HistoryRequestProps } from "./use-report-history";

type Overview = HistoryRequestProps["overview"];
export type LineSelection = { rolling: boolean; cumulative: boolean };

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

// The fixed trailing average may already supply some of the required months.
// Never expand its input or replace a clipped bar with a full calendar unit.
export function rollingHistoryRange(
  overview: Overview,
  average?: { from: string },
) {
  const { unit, opening, first, size } = rollingCalendar(overview);
  const compare = Temporal.PlainDate.compare;
  const end = Temporal.PlainDate.from(
    overview.periodDateRange.to.slice(0, 10),
  ).add({ days: 1 });
  if (compare(first.add({ [unit]: 1 }), end) > 0) return;
  const earliest = first.subtract({ [unit]: size - 1 });
  const from = compare(opening, earliest) > 0 ? opening : earliest;
  const before = average ? Temporal.PlainDate.from(average.from) : first;
  if (compare(from, before) >= 0) return;
  const to = before.subtract({ days: 1 });
  const periodDateRange = { from: from.toString(), to: to.toString() };
  if (!overview.multiYear) return { ...overview, periodDateRange };
  const { multiYear } = resolveCalendarRange({ rangeUnit: unit, from, to });
  return { ...overview, periodDateRange, multiYear };
}

function flowIssue(point: PeriodHistoryPoint, metric: HistoryMetric) {
  // Ordinary monthly reads only have a book-wide incomplete flag.
  return point.valuation
    ? point.valuation[metric]
    : point.incomplete?.flows
      ? "partial"
      : undefined;
}

export function historyLines(
  overview: Overview,
  metric: HistoryMetric,
  points: PeriodHistoryPoint[],
  prior: PeriodHistoryPoint[],
  selection: LineSelection,
) {
  const { unit, opening, first, size } = rollingCalendar(overview);
  const complete = [...prior];
  let running = toMoney(0);
  let runningIssue: ReturnType<typeof flowIssue>;
  return points.map((point) => {
    const issue = flowIssue(point, metric);
    if (issue === "unavailable" || !runningIssue) runningIssue = issue;
    running = moneyAdd(running, point[metric]);
    const cumulative = selection.cumulative
      ? {
          value: runningIssue === "unavailable" ? null : toMoneyNumber(running),
          issue: runningIssue,
        }
      : undefined;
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
    complete.push(point);
    const count = Math.min(
      size,
      opening.until(end, { largestUnit: unit })[unit],
    );
    // A short window is valid only at the known start of the book.
    const window = complete.slice(-count);
    if (window.length < count) return { cumulative, rolling: undefined };
    const issues = window.map((item) => flowIssue(item, metric));
    const status: ConversionIssue | undefined = issues.includes("unavailable")
      ? "unavailable"
      : issues.includes("partial")
        ? "partial"
        : undefined;
    return {
      cumulative,
      rolling: {
        count,
        issue: status,
        value:
          status === "unavailable"
            ? null
            : toMoneyNumber(
                moneyDivide(
                  moneySum(window.map((item) => item[metric])),
                  count,
                ),
              ),
      },
    };
  });
}
