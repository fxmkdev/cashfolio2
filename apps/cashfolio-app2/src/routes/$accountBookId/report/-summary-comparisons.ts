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

export function summaryComparisons(
  overview: ReportPageViewProps["overview"],
  mode: Exclude<ComparisonMode, "off">,
  points: PeriodHistoryPoint[],
  currencyFormatter: Intl.NumberFormat,
  t: TFunction<string>,
) {
  const windows = priorWindows(overview, points.length);
  const previous = windows.at(-1);
  const flows = points.filter(
    (_, i) => windows[i].from >= overview.minBookingDate.slice(0, 10),
  );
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
  const count = flows.length;
  const close = points.at(-1);
  const incompleteFlows =
    mode === "average"
      ? count >= 2 && flows.some((point) => point.incomplete?.flows)
      : flows.at(-1)?.incomplete?.flows;
  function caption() {
    if (mode === "average") {
      if (count < 2) return t("reports:insufficientAverage");
      return overview.selectedGranularity === "month"
        ? t("reports:comparisonMonths", { count })
        : t("reports:yearlyAverage", { count });
    }
    if (!count || !previous) return t("reports:insufficientPrevious");
    return t("reports:comparedWith", {
      baseline: dates.formatRange(
        new Date(previous.from),
        new Date(previous.to),
      ),
    });
  }

  return {
    incomplete: Boolean(close?.incomplete?.balances || incompleteFlows),
    caption: caption(),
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
