import { Temporal } from "../temporal";
import {
  calendarSpan,
  parseCalendarRange,
  rangeValue,
  startOfUnit,
  type RangeUnit,
} from "./calendar-range";
import { multiYearPeriod, type MultiYearCoverage } from "./multi-year-period";
import {
  parseExplicitMonthPeriod,
  parseExplicitYearPeriod,
  rollingPeriod,
  type ExplicitPeriodSelection,
} from "./period";

type Day = Temporal.PlainDate;
type Granularity = ExplicitPeriodSelection["granularity"];
// Store the whole calendar span so an elapsed cutoff can move independently.
export type ManualComparison = `${RangeUnit}_${string}_${string}`;
export type ChosenComparison = "lastYear" | ManualComparison;
export type FlowComparisonMode = "previous" | "average" | ChosenComparison;
export type ComparisonMode = FlowComparisonMode | "off";
export type ComparisonPeriod = {
  from: string;
  to: string;
  periodValue: string;
};

export function isChosenComparison(value: unknown): value is ChosenComparison {
  if (value === "lastYear") return true;
  if (typeof value !== "string") return false;
  const range = parseCalendarRange(value);
  if (!range) return false;
  const { start, end } = calendarSpan(range.rangeUnit, range.from, range.to);
  return range.from.equals(start) && range.to.add({ days: 1 }).equals(end);
}

export function comparisonRange(
  coverage: MultiYearCoverage | undefined,
  from: string,
) {
  if (!coverage || coverage.lifetime || !coverage.yearCount) return;
  return {
    from,
    unit: "rangeUnit" in coverage ? coverage.rangeUnit : ("years" as const),
    requestedYears: coverage.requestedYears,
  };
}
export type ComparisonRange = ReturnType<typeof comparisonRange>;

export function comparisonCalendar(
  end: string,
  granularity: Granularity,
  bookStart: string,
  range?: ComparisonRange,
) {
  if (granularity === "multi-year" && !range) return;
  const close = Temporal.PlainDate.from(end.slice(0, 10));
  const unit = range?.unit ?? (granularity === "year" ? "years" : "months");
  const first = range
    ? Temporal.PlainDate.from(range.from.slice(0, 10))
    : startOfUnit(close, unit).subtract({
        months: granularity === "rolling" ? 11 : 0,
      });
  const { start, count } = calendarSpan(unit, first, close);
  if (!start.equals(first) || count < 1) return;
  const opening = Temporal.PlainDate.from(bookStart.slice(0, 10));
  const openingUnit = startOfUnit(opening, unit);
  const min = opening.equals(openingUnit)
    ? opening
    : openingUnit.add({ [unit]: 1 });
  const max = start.subtract({ [unit]: 1 });
  if (Temporal.PlainDate.compare(min, max) > 0) return;

  function manual(from: Day): ManualComparison {
    const to = from.add({ [unit]: count }).subtract({ days: 1 });
    return `${unit}_${from}_${to}`;
  }

  function resolve(
    mode: Exclude<FlowComparisonMode, "average">,
  ): ComparisonPeriod | undefined {
    const from =
      mode === "previous"
        ? start.subtract({ [unit]: count })
        : mode === "lastYear"
          ? start.subtract({ years: 1 })
          : parseCalendarRange(mode)?.from;
    if (
      !from ||
      Temporal.PlainDate.compare(from, min) < 0 ||
      Temporal.PlainDate.compare(from, max) > 0
    )
      return;
    if (mode !== "previous" && mode !== "lastYear" && mode !== manual(from))
      return;
    const final = from.add({ [unit]: count - 1 });
    // Complete months keep their last day. Years in progress match month/day.
    const to =
      unit === "months"
        ? final.with({
            day:
              close.day === close.daysInMonth ? final.daysInMonth : close.day,
          })
        : close.with({ year: final.year });
    const periodValue = periodKey(granularity, range, unit, from, to);
    return { from: from.toString(), to: to.toString(), periodValue };
  }
  return { unit, count, min, max, manual, resolve };
}

function periodKey(
  granularity: Granularity,
  range: ComparisonRange,
  unit: RangeUnit,
  from: Day,
  to: Day,
) {
  if (granularity === "month") return from.toPlainYearMonth().toString();
  if (granularity === "year") return String(from.year);
  if (granularity === "rolling")
    return rollingPeriod(to.year, to.month - 1).value;
  if (range?.requestedYears)
    return multiYearPeriod(range.requestedYears, to.year).value;
  return rangeValue(unit, from, to);
}

export function comparisonLedgerPeriod({
  periodValue,
  from,
  to,
}: ComparisonPeriod) {
  const last = Temporal.PlainDate.from(to);
  if (
    parseExplicitYearPeriod(periodValue) &&
    last.dayOfYear !== last.daysInYear
  )
    return rangeValue("years", Temporal.PlainDate.from(from), last);
  if (parseExplicitMonthPeriod(periodValue) && last.day !== last.daysInMonth)
    return rangeValue("months", Temporal.PlainDate.from(from), last);
  return periodValue;
}
