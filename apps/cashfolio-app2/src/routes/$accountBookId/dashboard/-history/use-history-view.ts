import { isChosenComparison } from "@/shared/reporting/comparison-calendar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useHistoryScopeLabels } from "@/hooks/use-report-labels";
import {
  DEFAULT_HISTORY_METRIC,
  isAreaHistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import type { ComparisonMode } from "../-selector/-page-session-state";
import type { ReportHistoryBatch } from "./monthly-history";
import type { HistoryNavigation, HistoryReturn } from "./point-navigation";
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
  // A missing earlier month must not block a closing balance.
  const needsAverage =
    showHistory && allowExtras && !yearly && !isAreaHistoryMetric(metric);
  const average = useReportHistory(props, "average", undefined, needsAverage);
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
    needsAverage && !!option,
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
    hasHistory: !!totals.data?.points.length,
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
  navigation?: HistoryNavigation,
) {
  const restore = navigation?.restore;
  const { overview } = props;
  const showHistory = !!props.loadHistory;
  const annual = !!overview.multiYear;
  const canCompareYears =
    showHistory && !annual && overview.selectedGranularity !== "month";
  const [compareYears, setYearly] = useState(false);
  if (!canCompareYears && compareYears) setYearly(false);
  const yearly = annual || compareYears;
  const series = useChartSeries(props, showHistory, yearly, allowExtras);
  // A drill into another Period reuses this component. Apply a snapshot only
  // on return, so ordinary header changes keep the user's latest view.
  const [previousReturn, setPreviousReturn] = useState<HistoryReturn>();
  const [pendingReturn, setPendingReturn] = useState<HistoryReturn>();
  const clearPendingReturn = useCallback(() => setPendingReturn(undefined), []);
  if (previousReturn !== restore) {
    setPreviousReturn(restore);
    setPendingReturn(restore);
    if (restore) {
      series.onChange(restore.view);
      setYearly(canCompareYears && restore.yearly);
    }
  }
  const [rolling, setRolling] = useState(false);
  const [cumulative, setCumulative] = useState(false);
  const canShowLines =
    (annual || (canCompareYears && !yearly)) &&
    !isAreaHistoryMetric(series.view.metric) &&
    (series.view.metric !== "cashFlow" || overview.hasCashAccounts) &&
    (series.request.data?.points.length ?? 0) > 1;
  const prior = useReportHistory(
    props,
    allowExtras && !annual ? "rollingWithAverage" : "rolling",
    series.selection,
    canShowLines && rolling && (!series.selection || !!series.option),
  );
  const count = useMemo(
    () =>
      (!allowExtras || annual) && comparisonMode !== "previous"
        ? 0
        : priorWindows(overview).length,
    [comparisonMode, allowExtras, annual, overview],
  );
  const needsYearly =
    allowExtras &&
    !annual &&
    yearly &&
    showHistory &&
    !!series.request.data?.points.length;
  const chosen = isChosenComparison(comparisonMode)
    ? comparisonMode
    : undefined;
  const selected = useReportHistory(
    props,
    "comparison",
    undefined,
    !!chosen,
    chosen,
  );
  const bookComparison = useBookComparison(
    props,
    chosen ? "off" : comparisonMode,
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
  // Keep breakdown grid actions mounted while the History series loads.
  const discard = navigation?.discard;
  const discardReturn = useCallback(() => {
    // An explicit choice supersedes Back even if the same scope is loading.
    clearPendingReturn();
    discard?.();
  }, [clearPendingReturn, discard]);
  const changeView = series.onChange;
  const onChange = useCallback(
    (view: HistoryViewSelection) => {
      discardReturn();
      changeView(view);
    },
    [discardReturn, changeView],
  );
  return {
    ...series,
    pendingReturn,
    clearPendingReturn,
    onChange,
    lines: canShowLines
      ? { rolling, setRolling, cumulative, setCumulative, prior }
      : undefined,
    allowExtras,
    showHistory,
    canCompareYears,
    yearly,
    setYearly(value: boolean) {
      discardReturn();
      setYearly(value);
    },
    bookComparison: chosen ? selected : bookComparison,
    // A summary comparison must never block or replace History actuals.
    extra: needsYearly ? comparison : series.monthlyAverage,
  };
}
