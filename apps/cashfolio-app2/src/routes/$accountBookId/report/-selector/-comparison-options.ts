import { Temporal } from "@/shared/temporal";
import {
  comparisonPeriods,
  isSpecificPeriod,
  type ComparisonPeriod,
} from "@/shared/reporting/comparison-periods";
import type { ReportPageViewProps } from "../-page-view";

export function comparisonPeriodFormatter(
  granularity: ReportPageViewProps["overview"]["selectedGranularity"],
  locale: string,
) {
  // Reuse the formatter across all months, including books with decades of data.
  const dates = new Intl.DateTimeFormat(locale, {
    month: granularity === "rolling" ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return ({ periodValue, from, to }: ComparisonPeriod) => {
    if (granularity === "year") return periodValue;
    const start = dates.format(new Date(from));
    return granularity === "rolling"
      ? `${start} – ${dates.format(new Date(to))}`
      : start;
  };
}

export function comparisonOptions(
  {
    selectedGranularity: granularity,
    periodDateRange: { to },
    minBookingDate,
  }: Pick<
    ReportPageViewProps["overview"],
    "selectedGranularity" | "periodDateRange" | "minBookingDate"
  >,
  locale: string,
) {
  if (granularity === "multi-year") return [];
  const step = granularity === "year" ? { years: 1 } : { months: 1 };
  let end = Temporal.PlainDate.from(to.slice(0, 10)).toPlainYearMonth();
  const format = comparisonPeriodFormatter(granularity, locale);
  const options = [];
  while (true) {
    end = end.subtract(step);
    const value =
      granularity === "year"
        ? String(end.year)
        : granularity === "rolling"
          ? `12m-${end}`
          : end.toString();
    if (!isSpecificPeriod(value)) break;
    const [period] = comparisonPeriods(to, granularity, minBookingDate, value);
    if (!period) break;
    options.push({ value, label: format(period) });
  }
  return options;
}
