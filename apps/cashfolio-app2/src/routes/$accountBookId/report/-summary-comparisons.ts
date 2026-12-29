import {
  flowComparisonPeriods,
  type FlowComparisonMode,
  type ComparisonPeriod,
} from "@/shared/reporting/comparison-periods";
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
  const dates = new Intl.DateTimeFormat(
    currencyFormatter.resolvedOptions().locale,
    { timeZone: "UTC", dateStyle: "medium" },
  );
  const formatChange = createChangeFormatter(currencyFormatter);
  const { stats } = overview;
  const balances = {
    assets: stats.endOfPeriodAssets,
    liabilities: stats.endOfPeriodLiabilities,
    netWorth: stats.endOfPeriodNetWorth,
  };
  const close = points.at(-1);
  const incompleteFlows = flows.some((point) => point.incomplete?.flows);
  return {
    incomplete: Boolean(close?.incomplete?.balances || incompleteFlows),
    caption: flowCaption(
      mode,
      periods,
      overview.selectedGranularity === "month",
      dates,
      t,
    ),
    closingCaption:
      previous && points.length
        ? t("reports:comparedWith", {
            baseline: dates.format(new Date(previous.to)),
          })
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
