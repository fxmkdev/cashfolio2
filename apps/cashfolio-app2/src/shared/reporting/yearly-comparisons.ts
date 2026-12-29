import { Temporal } from "../temporal";
import { rollingPeriod } from "./period";

export const COMPARISON_YEARS = 3;

// Keep partially covered windows for closing balances. Flows require
// coverage from the first day, which is checked when selecting a metric.
export function yearlyComparisons(
  end: string,
  rolling: boolean,
  bookStart: string,
) {
  const close = Temporal.PlainDate.from(end.slice(0, 10));
  const periods = [];
  for (let years = COMPARISON_YEARS; years > 0; years--) {
    const prior = close.subtract({ years });
    // Rolling periods always include the entire last month, even in leap years.
    const to = rolling ? prior.with({ day: prior.daysInMonth }) : prior;
    if (to.toString() < bookStart.slice(0, 10)) continue;
    const from = rolling
      ? to.with({ day: 1 }).subtract({ months: 11 })
      : to.with({ month: 1, day: 1 });
    periods.push({
      periodValue: rolling
        ? rollingPeriod(to.year, to.month - 1).value
        : String(to.year),
      from: from.toString(),
      to: to.toString(),
    });
  }
  return periods;
}
