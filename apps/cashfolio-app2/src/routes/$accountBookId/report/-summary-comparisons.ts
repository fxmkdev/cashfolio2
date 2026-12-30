import {
  COMPARISON_MONTHS,
  flowComparisonPeriods,
  type FlowComparisonMode,
  type ComparisonPeriod,
} from "@/shared/reporting/comparison-periods";
import { COMPARISON_YEARS } from "@/shared/reporting/yearly-comparisons";
import { Temporal } from "@/shared/temporal";
import type { TFunction } from "i18next";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { ReportPageViewProps } from "./-page-view";
import type { ComparisonMode } from "./-selector/-page-session-state";
import {
  comparisonBaseline,
  createChangeFormatter,
  priorWindows,
} from "./-history/yearly-history";

export function flowCaption(
  mode: FlowComparisonMode,
  periods: ComparisonPeriod[],
  monthly: boolean,
  dates: Intl.DateTimeFormat,
  t: TFunction<string>,
) {
  const count = periods.length;
  if (mode === "average") {
    if (!count) return t("reports:insufficientAverage");
    return monthly
      ? t("reports:comparisonMonths", { count })
      : t("reports:yearlyAverage", { count });
  }
  const previous = periods.at(-1);
  if (!previous) return t("reports:insufficientPrevious");
  return t("reports:comparedWith", {
    baseline: dates.formatRange(new Date(previous.from), new Date(previous.to)),
  });
}

function averageRange(
  overview: ReportPageViewProps["overview"],
  periods: ComparisonPeriod[],
  locale: string,
  t: TFunction<string>,
) {
  const { selectedGranularity, periodDateRange } = overview;
  const monthly = selectedGranularity === "month";
  const range = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: selectedGranularity === "year" ? undefined : "short",
  }).formatRange(
    new Date(periods[0].from),
    new Date(periods[periods.length - 1].to),
  );

  const end = Temporal.PlainDate.from(periodDateRange.to.slice(0, 10));
  if (monthly && end.day < end.daysInMonth) {
    return t("reports:comparisonThroughDay", { range, day: end.day });
  }
  if (selectedGranularity === "year" && end.dayOfYear < end.daysInYear) {
    const date = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }).format(new Date(periodDateRange.to));
    return t("reports:comparisonThroughDate", { range, date });
  }
  return range;
}

export function summaryComparisons(
  overview: ReportPageViewProps["overview"],
  mode: Exclude<ComparisonMode, "off">,
  points: PeriodHistoryPoint[],
  currencyFormatter: Intl.NumberFormat,
  t: TFunction<string>,
) {
  const windows = priorWindows(overview, points.length);
  const previous = windows.at(-1);
  const periods = flowComparisonPeriods(windows, overview.minBookingDate, mode);
  const flows = points.slice(points.length - periods.length);
  const { locale } = currencyFormatter.resolvedOptions();
  const dates = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  });
  const formatChange = createChangeFormatter(currencyFormatter);
  const { stats } = overview;
  const balances = {
    assets: stats.endOfPeriodAssets,
    liabilities: stats.endOfPeriodLiabilities,
    netWorth: stats.endOfPeriodNetWorth,
  };
  const close = points.at(-1);
  const closingDate =
    previous && close ? dates.format(new Date(previous.to)) : undefined;
  const caption = flowCaption(
    mode,
    periods,
    overview.selectedGranularity === "month",
    dates,
    t,
  );
  const incompleteFlows = flows.some((point) => point.incomplete?.flows);
  return {
    incomplete: Boolean(close?.incomplete?.balances || incompleteFlows),
    caption:
      mode === "average" && periods.length
        ? `${caption} · ${averageRange(overview, periods, locale, t)}`
        : caption,
    explanation:
      mode === "average"
        ? t("reports:comparisonAverage", {
            limit:
              overview.selectedGranularity === "month"
                ? COMPARISON_MONTHS
                : COMPARISON_YEARS,
          })
        : t("reports:comparisonPrevious"),
    ranges: periods.map(({ from, to }) =>
      dates.formatRange(new Date(from), new Date(to)),
    ),
    closingDate,
    closingCaption: closingDate
      ? t("reports:comparedWith", { baseline: closingDate })
      : undefined,
    change(metric: HistoryMetric) {
      if (metric === "cashFlow" && !overview.hasCashAccounts) return undefined;
      if (isAreaHistoryMetric(metric)) {
        return close ? formatChange(balances[metric], close[metric]) : "—";
      }
      const baseline = comparisonBaseline(flows, metric)[mode];
      return baseline === null ? "—" : formatChange(stats[metric], baseline);
    },
  };
}
