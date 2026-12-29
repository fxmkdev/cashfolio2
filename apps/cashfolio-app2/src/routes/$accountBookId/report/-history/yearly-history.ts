import {
  moneyDivide,
  moneySubtract,
  moneySum,
  toMoneyNumber,
} from "@/shared/money";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import { yearlyComparisons } from "@/shared/reporting/yearly-comparisons";
import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { UserLocale } from "@/user-locale";
import type { ReportPageViewProps } from "../-page-view";
import type { ReportHistoryBatch } from "./monthly-history";

type Overview = Pick<
  ReportPageViewProps["overview"],
  | "selectedGranularity"
  | "selectedYear"
  | "selectedMonth"
  | "periodDateRange"
  | "minBookingDate"
  | "referenceCurrency"
  | "bookRevision"
>;

function priorWindows(overview: Overview) {
  return yearlyComparisons(
    overview.periodDateRange.to,
    overview.selectedGranularity === "rolling",
    overview.minBookingDate,
  );
}

export function matchesComparisons(
  overview: Overview,
  batch: ReportHistoryBatch,
) {
  const windows = priorWindows(overview);
  return (
    !!overview.bookRevision &&
    batch.revision === overview.bookRevision &&
    batch.referenceCurrency === overview.referenceCurrency &&
    windows.length === batch.points.length &&
    windows.every(
      ({ periodValue, to }, i) =>
        batch.points[i].periodValue === periodValue &&
        batch.points[i].periodEndDate.slice(0, 10) === to,
    )
  );
}

export function difference(value: number, baseline: number) {
  const change = moneySubtract(value, baseline);
  return {
    amount: toMoneyNumber(change),
    rate: baseline > 0 ? toMoneyNumber(moneyDivide(change, baseline)) : null,
  };
}

export function yearlySummary(
  overview: Overview,
  metric: HistoryMetric,
  current: number,
  lastMonth: PeriodHistoryPoint,
  earlier: PeriodHistoryPoint[],
  locale: UserLocale,
) {
  const balance = isAreaHistoryMetric(metric);
  const windows = priorWindows(overview);
  const dates = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const label = (from: string, to: string) =>
    balance
      ? dates.format(new Date(to))
      : dates.formatRange(new Date(from), new Date(to));
  const points = earlier.flatMap((point, i) => {
    const { from, to } = windows[i];
    if (!balance && from < overview.minBookingDate.slice(0, 10)) return [];
    return [{ ...point, periodLabel: label(from, to) }];
  });
  const previous = points.at(-1)?.[metric] ?? null;
  const count = points.length;
  const average =
    !balance && count >= 2
      ? toMoneyNumber(
          moneyDivide(moneySum(points.map((point) => point[metric])), count),
        )
      : null;
  const { from, to } = overview.periodDateRange;
  const range = label(
    from > overview.minBookingDate ? from : overview.minBookingDate,
    to,
  );
  points.push({
    ...lastMonth,
    [metric]: current,
    periodValue: getSelectedExplicitPeriodValue(overview),
    periodLabel: range,
    periodEndDate: to,
  });
  return { points, current, range, previous, average, count };
}
