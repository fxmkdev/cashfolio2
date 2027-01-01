import { reportAmount } from "../-amount-format";
import {
  moneyDivide,
  moneySubtract,
  moneySum,
  toMoneyNumber,
} from "@/shared/money";
import { type HistoryMetric } from "@/shared/reporting/history-metric";
import {
  comparisonRange,
  type FlowComparisonMode,
} from "@/shared/reporting/comparison-calendar";
import { comparisonPeriods } from "@/shared/reporting/comparison-periods";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { ReportPageViewProps } from "../-page-view";
import type { ReportHistoryBatch } from "./monthly-history";

type Overview = Pick<
  ReportPageViewProps["overview"],
  | "multiYear"
  | "selectedGranularity"
  | "selectedYear"
  | "selectedMonth"
  | "periodDateRange"
  | "minBookingDate"
  | "referenceCurrency"
  | "bookRevision"
>;

export function priorWindows(
  overview: Overview,
  months?: number,
  mode?: FlowComparisonMode,
) {
  return comparisonPeriods(
    overview.periodDateRange.to,
    overview.selectedGranularity,
    overview.minBookingDate,
    months,
    comparisonRange(overview.multiYear, overview.periodDateRange.from),
    mode,
  );
}

export function matchesComparisons(
  overview: Overview,
  batch: ReportHistoryBatch,
  months?: number,
  mode?: FlowComparisonMode,
) {
  const windows = priorWindows(overview, months, mode);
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

export function createChangeFormatter(
  currencyFormatter: Intl.NumberFormat,
  overDuration?: (amount: string) => string,
) {
  const { locale, currency, minimumFractionDigits, maximumFractionDigits } =
    currencyFormatter.resolvedOptions();
  const amountFormat = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
    signDisplay: "exceptZero",
  });
  const percentFormat = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  return (
    value: number,
    baseline: number,
    divisor = 1,
    precision: "standard" | "rounded" = "standard",
  ) => {
    const delta = difference(value, baseline);
    const change =
      (precision === "rounded"
        ? reportAmount(amountFormat, delta.amount, "table", divisor)
        : amountFormat.format(
            toMoneyNumber(moneyDivide(delta.amount, divisor)),
          )) +
      (delta.rate !== null ? ` (${percentFormat.format(delta.rate)})` : "");
    return precision === "standard" && divisor !== 1 && overDuration
      ? [change, overDuration(amountFormat.format(delta.amount))].join(" · ")
      : change;
  };
}

export function comparisonAverage(
  points: PeriodHistoryPoint[],
  metric: HistoryMetric,
) {
  if (points.length < 2) return null;
  return toMoneyNumber(
    moneyDivide(moneySum(points.map((point) => point[metric])), points.length),
  );
}
