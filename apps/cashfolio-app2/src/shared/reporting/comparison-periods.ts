import { Temporal } from "../temporal";
import { parseExplicitPeriodSelection } from "./period";
import { yearlyComparisons } from "./yearly-comparisons";

export const COMPARISON_MONTHS = 12;

export type SpecificPeriod =
  `${number}` | `${number}-${number}` | `12m-${number}-${number}`;

export function isSpecificPeriod(value: unknown): value is SpecificPeriod {
  if (typeof value !== "string") return false;
  const period = parseExplicitPeriodSelection(value);
  return !!period && period.granularity !== "multi-year";
}

type Granularity = "month" | "year" | "rolling" | "multi-year";

function specificWindow(
  end: string,
  granularity: Granularity,
  bookStart: string,
  periodValue: SpecificPeriod,
) {
  const period = parseExplicitPeriodSelection(periodValue);
  if (
    !period ||
    period.granularity === "multi-year" ||
    period.granularity !== granularity
  )
    return [];
  const close = Temporal.PlainDate.from(end.slice(0, 10));
  const target =
    period.granularity === "year"
      ? close.with({ year: period.year })
      : close.with({ year: period.year, month: period.month + 1 });
  if (Temporal.PlainDate.compare(target, close) >= 0) return [];
  const from =
    period.granularity === "year"
      ? target.with({ month: 1, day: 1 })
      : target
          .with({ day: 1 })
          .subtract({ months: period.granularity === "rolling" ? 11 : 0 });
  if (from.toString() < bookStart.slice(0, 10)) return [];
  const to =
    period.granularity === "rolling" ||
    (period.granularity === "month" && close.day === close.daysInMonth)
      ? target.with({ day: target.daysInMonth })
      : target;
  return [{ periodValue, from: from.toString(), to: to.toString() }];
}

export function comparisonPeriods(
  end: string,
  granularity: Granularity,
  bookStart: string,
  window: number | SpecificPeriod = COMPARISON_MONTHS,
) {
  if (typeof window === "string")
    return specificWindow(end, granularity, bookStart, window);
  if (granularity === "multi-year") return [];
  if (granularity !== "month")
    return yearlyComparisons(end, granularity === "rolling", bookStart);

  const close = Temporal.PlainDate.from(end.slice(0, 10));
  const periods = [];
  for (let offset = window; offset > 0; offset--) {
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

export type FlowComparisonMode = "previous" | "average" | SpecificPeriod;
export type ComparisonPeriod = ReturnType<typeof comparisonPeriods>[number];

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
