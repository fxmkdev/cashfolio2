import { multiYearPeriod, type MultiYearCoverage } from "./multi-year-period";
import {
  adjacentRange,
  calendarSpan,
  rangeValue,
  type RangeUnit,
} from "./calendar-range";
import { Temporal } from "../temporal";
import { yearlyComparisons } from "./yearly-comparisons";

export const COMPARISON_MONTHS = 12;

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
export function comparisonPeriods(
  end: string,
  granularity: "month" | "year" | "rolling" | "multi-year",
  bookStart: string,
  months = COMPARISON_MONTHS,
  range?: {
    from: string;
    unit: RangeUnit;
    requestedYears?: MultiYearCoverage["requestedYears"];
  },
) {
  if (granularity === "multi-year") {
    if (!range) return [];
    const from = Temporal.PlainDate.from(range.from.slice(0, 10)),
      to = Temporal.PlainDate.from(end.slice(0, 10));
    const span = calendarSpan(range.unit, from, to);
    if (!from.equals(span.start) || !to.add({ days: 1 }).equals(span.end))
      return [];
    const prev = adjacentRange(range.unit, from, to, -1);
    if (prev.from.toString() < bookStart.slice(0, 10)) return [];
    return [
      {
        from: prev.from.toString(),
        to: prev.to.toString(),
        periodValue: range.requestedYears
          ? multiYearPeriod(range.requestedYears, prev.to.year).value
          : rangeValue(range.unit, prev.from, prev.to),
      },
    ];
  }
  if (granularity !== "month")
    return yearlyComparisons(end, granularity === "rolling", bookStart);

  const close = Temporal.PlainDate.from(end.slice(0, 10));
  const periods = [];
  for (let offset = months; offset > 0; offset--) {
    // Subtract from the original cutoff each time so February never
    // shortens January. Completed months always compare through month end.
    const prior = close.subtract({ months: offset });
    const to =
      close.day === close.daysInMonth
        ? prior.with({ day: prior.daysInMonth })
        : prior;
    if (to.toString() < bookStart.slice(0, 10)) continue;
    periods.push({
      periodValue: to.toPlainYearMonth().toString(),
      from: to.with({ day: 1 }).toString(),
      to: to.toString(),
    });
  }
  return periods;
}

export type FlowComparisonMode = "previous" | "average";
export type ComparisonPeriod = ReturnType<typeof comparisonPeriods>[number];

// Unlike closing balances, flows need coverage from the start of each window.
export function flowComparisonPeriods(
  windows: ComparisonPeriod[],
  bookStart: string,
  mode: FlowComparisonMode,
) {
  const covered = windows.filter(({ from }) => from >= bookStart.slice(0, 10));
  if (mode === "previous") return covered.slice(-1);
  return covered.length >= 2 ? covered : [];
}
