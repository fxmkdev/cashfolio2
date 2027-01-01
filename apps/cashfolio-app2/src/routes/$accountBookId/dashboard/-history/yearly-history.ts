import { reportAmount } from "../-amount-format";
import type { ConversionIssue } from "@/shared/reporting/period-display";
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
import {
  comparisonRange,
  type FlowComparisonMode,
} from "@/shared/reporting/comparison-calendar";
import { comparisonPeriods } from "@/shared/reporting/comparison-periods";
import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { UserLocale } from "@/user-locale";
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

export function comparisonBaseline(
  points: PeriodHistoryPoint[],
  metric: HistoryMetric,
) {
  const previous = points.at(-1)?.[metric] ?? null;
  const count = points.length;
  const average =
    !isAreaHistoryMetric(metric) && count >= 2
      ? toMoneyNumber(
          moneyDivide(moneySum(points.map((point) => point[metric])), count),
        )
      : null;
  return { previous, average, count };
}

export function yearlySummary(
  overview: Overview,
  metric: HistoryMetric,
  current: number,
  lastMonth: PeriodHistoryPoint,
  earlier: PeriodHistoryPoint[],
  locale: UserLocale,
  issue?: ConversionIssue,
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
    return [{ ...point, periodStartDate: from, periodLabel: label(from, to) }];
  });
  // Summary cards use numeric baselines with a shared warning. Only the
  // History chart leaves unavailable comparisons blank.
  const baseline = comparisonBaseline(points, metric);
  const previous =
    points.at(-1)?.valuation?.[metric] === "unavailable"
      ? null
      : baseline.previous;
  const average = points.some(
    (point) => point.valuation?.[metric] === "unavailable",
  )
    ? null
    : baseline.average;
  const { from, to } = overview.periodDateRange;
  const range = label(
    from > overview.minBookingDate ? from : overview.minBookingDate,
    to,
  );
  points.push({
    ...lastMonth,
    [metric]: current,
    // Flows use report-wide evidence. Only balances describe the last close.
    incomplete: balance ? lastMonth.incomplete : undefined,
    valuation: balance
      ? lastMonth.valuation
      : issue
        ? { [metric]: issue }
        : undefined,
    periodValue: getSelectedExplicitPeriodValue(overview),
    periodLabel: range,
    periodStartDate: from,
    periodEndDate: to,
  });
  return {
    points,
    current,
    range,
    previous,
    average,
    count: baseline.count,
    ...(issue && { issue }),
  };
}
