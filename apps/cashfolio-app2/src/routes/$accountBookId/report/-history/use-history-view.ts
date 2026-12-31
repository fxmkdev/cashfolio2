import { useEffect, useMemo, useState } from "react";
import { isSpecificPeriod } from "@/shared/reporting/comparison-periods";
import { useHistoryScopeLabels } from "@/hooks/use-report-labels";
import { DEFAULT_HISTORY_METRIC } from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import type { ComparisonMode } from "../-selector/-page-session-state";
import type { ReportHistoryBatch } from "./monthly-history";
import { priorWindows } from "./yearly-history";
import {
  useReportHistory,
  type HistoryRequestProps,
} from "./use-report-history";

type ReportHistoryView = HistoryViewSelection & { resetForPeriod?: string };

const emptyOptions: ReportHistoryBatch["scopeOptions"] = {
  cashFlow: [],
  income: [],
  expenses: [],
  netWorth: [],
  gainsLosses: [],
};

function useBookComparison(
  props: HistoryRequestProps,
  comparisonMode: ComparisonMode,
  count: number,
  chartNeedsTotals: boolean,
) {
  const { overview } = props;
  const monthly = overview.selectedGranularity === "month";
  // Only reuse a successful average. A failed or cancelled request for
  // twelve months must not block switching back to a single month.
  const [expanded, setExpanded] = useState<typeof overview>();
  const useSingleMonth =
    monthly &&
    (count === 1 || (comparisonMode === "previous" && expanded !== overview));
  const bookComparison = useReportHistory(
    props,
    useSingleMonth ? "previousMonth" : "comparison",
    undefined,
    count > 0 && (comparisonMode !== "off" || chartNeedsTotals),
  );
  if (expanded && (expanded !== overview || comparisonMode === "off"))
    setExpanded(undefined);
  else if (
    !expanded &&
    monthly &&
    count > 1 &&
    comparisonMode === "average" &&
    bookComparison.data
  )
    setExpanded(overview);

  return bookComparison;
}

function useChartSeries(
  props: HistoryRequestProps,
  showHistory: boolean,
  yearly: boolean,
  allowExtras: boolean,
) {
  const [view, onChange] = useState<ReportHistoryView>({
    metric: DEFAULT_HISTORY_METRIC,
    scope: "total",
  });
  const { metric, scope, resetForPeriod } = view;
  const kind = props.overview.multiYear ? "annual" : "report";
  const totals = useReportHistory(props, kind, undefined, showHistory);
  const average = useReportHistory(
    props,
    "average",
    undefined,
    allowExtras && showHistory && !yearly,
  );
  const options = useHistoryScopeLabels(
    totals.data?.scopeOptions ?? emptyOptions,
  );
  const selection =
    isHistoryScopedMetric(metric) && scope !== "total"
      ? { metric, scope }
      : undefined;
  const option =
    selection && options[selection.metric].find((item) => item.value === scope);
  // Annual actuals need the selected scope's points. For the old Yearly
  // comparison only scoped closing balances need the monthly series.
  const needsSeries =
    !!option && (kind === "annual" || !yearly || metric === "netWorth");
  const scoped = useReportHistory(props, kind, selection, needsSeries);
  const scopedAverage = useReportHistory(
    props,
    "average",
    selection,
    allowExtras && !yearly && !!option,
  );
  const request = needsSeries ? scoped : totals;

  // Bounded History batches can echo an absent scope. Check the period's
  // options before requesting it or showing its label.
  const missing = !!(totals.data && selection && !option);
  const period = props.overview.selectedPeriodValue;
  useEffect(() => {
    if (missing) onChange({ metric, scope: "total", resetForPeriod: period });
  }, [missing, metric, period, onChange]);

  if (resetForPeriod && resetForPeriod !== period)
    onChange({ metric, scope: "total" });
  return {
    view,
    onChange,
    request,
    options,
    option,
    selection,
    monthlyAverage: option ? scopedAverage : average,
    showFallback: resetForPeriod === period,
  };
}

export function useHistoryView(
  props: HistoryRequestProps,
  comparisonMode: ComparisonMode,
  allowExtras = true,
) {
  const { overview } = props;
  const showHistory =
    overview.selectedGranularity !== "month" && !!props.loadHistory;
  const annual = !!overview.multiYear;
  const [compareYears, setYearly] = useState(false);
  if ((!showHistory || annual) && compareYears) setYearly(false);
  const yearly = annual || compareYears;
  const series = useChartSeries(props, showHistory, yearly, allowExtras);
  const count = useMemo(
    () => (annual || !allowExtras ? 0 : priorWindows(overview).length),
    [annual, allowExtras, overview],
  );
  const needsYearly =
    !annual && yearly && showHistory && !!series.request.data?.points.length;
  // An explicit comparison never replaces the chart's prior years.
  const baseline = isSpecificPeriod(comparisonMode)
    ? comparisonMode
    : undefined;
  const specific = useReportHistory(
    props,
    "comparison",
    undefined,
    !!baseline && allowExtras,
    baseline,
  );
  const bookComparison = useBookComparison(
    props,
    baseline ? "off" : comparisonMode,
    count,
    needsYearly && !series.option,
  );
  const scopedComparison = useReportHistory(
    props,
    "comparison",
    series.selection,
    count > 0 && needsYearly && !!series.option,
  );
  const comparison = series.option ? scopedComparison : bookComparison;
  return {
    ...series,
    allowExtras,
    showHistory,
    yearly,
    setYearly,
    bookComparison: baseline ? specific : bookComparison,
    extra: yearly ? comparison : series.monthlyAverage,
  };
}
