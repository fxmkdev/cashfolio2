import { Temporal } from "../temporal";
import { yearlyComparisons } from "./yearly-comparisons";

export const COMPARISON_MONTHS = 12;

export function comparisonPeriods(
  end: string,
  granularity: "month" | "year" | "rolling" | "multi-year",
  bookStart: string,
  months = COMPARISON_MONTHS,
) {
  if (granularity === "multi-year") return [];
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
