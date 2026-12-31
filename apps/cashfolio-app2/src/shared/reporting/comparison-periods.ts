import {
  comparisonCalendar,
  isChosenComparison,
  type ComparisonRange,
  type FlowComparisonMode,
  type ComparisonPeriod,
} from "./comparison-calendar";
import { Temporal } from "../temporal";
import { yearlyComparisons } from "./yearly-comparisons";

export const COMPARISON_MONTHS = 12;

export function comparisonPeriods(
  end: string,
  granularity: "month" | "year" | "rolling" | "multi-year",
  bookStart: string,
  months = COMPARISON_MONTHS,
  range?: ComparisonRange,
  mode: FlowComparisonMode = "previous",
): ComparisonPeriod[] {
  if (granularity === "multi-year" || isChosenComparison(mode)) {
    if (mode === "average") return [];
    const window = comparisonCalendar(
      end,
      granularity,
      bookStart,
      range,
    )?.resolve(mode);
    return window ? [window] : [];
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

// Unlike closing balances, flows need coverage from the start of each window.
export function flowComparisonPeriods(
  windows: ComparisonPeriod[],
  bookStart: string,
  mode: FlowComparisonMode,
) {
  const covered = windows.filter(({ from }) => from >= bookStart.slice(0, 10));
  if (mode !== "average") return covered.slice(-1);
  return covered.length >= 2 ? covered : [];
}
