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
import { sameHistorySnapshot } from "./annual-history";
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

// A publication or UTC day can change between reads without a book edit.
// Suppress only the mismatched extra data and keep the verified chart.
function forSnapshot(
  request: ReturnType<typeof useReportHistory>,
  actuals: ReportHistoryBatch | null | undefined,
) {
  return actuals && request.data && !sameHistorySnapshot(actuals, request.data)
    ? { ...request, data: null }
    : request;
}

function useComparisons(
  props: HistoryRequestProps,
  comparisonMode: ComparisonMode,
  count: number,
  chartNeedsYears: boolean,
  actuals: ReportHistoryBatch | null | undefined,
  selection?: Parameters<typeof useReportHistory>[2],
) {
  const { overview } = props;
  const monthly = overview.selectedGranularity === "month";
  // Only reuse a successful average. A failed or cancelled request for
  // twelve months must not block switching back to a single month.
  const [expanded, setExpanded] = useState<{
    overview: typeof overview;
    selection: typeof selection;
  }>();
  const reusable =
    expanded?.overview === overview &&
    expanded.selection?.metric === selection?.metric &&
    expanded.selection?.scope === selection?.scope;
  const useSingleMonth =
    monthly && (count === 1 || (comparisonMode === "previous" && !reusable));
  const chosen = isChosenComparison(comparisonMode)
    ? comparisonMode
    : undefined;
  const selected = useReportHistory(
    props,
    "comparison",
    selection,
    !!chosen,
    chosen,
  );
  // Previous Period and Historical Average can share the Yearly chart's windows.
  // An explicitly chosen range must never replace those contextual bars.
  const windows = forSnapshot(
    useReportHistory(
      props,
      useSingleMonth ? "previousMonth" : "comparison",
      selection,
      count > 0 &&
        (chartNeedsYears ||
          comparisonMode === "previous" ||
          comparisonMode === "average"),
    ),
    actuals,
  );
  if (expanded && (!reusable || comparisonMode === "off" || chosen))
    setExpanded(undefined);
  else if (
    !expanded &&
    monthly &&
    count > 1 &&
    comparisonMode === "average" &&
    windows.data
  )
    setExpanded({ overview, selection });

  return {
    comparison: chosen ? forSnapshot(selected, actuals) : windows,
    windows,
  };
}

function useChartSeries(
  props: HistoryRequestProps,
  showHistory: boolean,
  yearly: boolean,
) {
  const [view, onChange] = useState<ReportHistoryView>({
    metric: DEFAULT_HISTORY_METRIC,
    scope: "total",
  });
  const { metric, scope, resetForPeriod } = view;
  const kind = props.overview.multiYear ? "annual" : "report";
  const totals = useReportHistory(props, kind, undefined, showHistory);
  const options = useHistoryScopeLabels(
    totals.data?.scopeOptions ?? emptyOptions,
  );
  const selection =
    isHistoryScopedMetric(metric) && scope !== "total"
      ? { metric, scope }
      : undefined;
  const option =
    selection && options[selection.metric].find((item) => item.value === scope);
  // Annual actuals need the selected scope's points. Yearly flows use
  // scoped overview totals, but closing balances need the monthly series.
  const needsSeries =
    !!option && (kind === "annual" || !yearly || metric === "netWorth");
  const scoped = useReportHistory(props, kind, selection, needsSeries);
  // Anchor all reads to the original book data. A scope and its comparison
  // can both arrive after a new price publication.
  const request = needsSeries ? forSnapshot(scoped, totals.data) : totals;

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
    bookData: totals.data,
    options,
    hasHistory: !!totals.data?.points.length,
    option,
    selection,
    showFallback: resetForPeriod === period,
  };
}

function useLines(
  props: HistoryRequestProps,
  series: ReturnType<typeof useChartSeries>,
  timeline: boolean,
) {
  const [rolling, setRolling] = useState(false);
  const [cumulative, setCumulative] = useState(false);
  const canShowLines =
    timeline &&
    !isAreaHistoryMetric(series.view.metric) &&
    (series.view.metric !== "cashFlow" || props.overview.hasCashAccounts) &&
    (series.request.data?.points.length ?? 0) > 1;
  const prior = useReportHistory(
    props,
    "rolling",
    series.selection,
    canShowLines && rolling && (!series.selection || !!series.option),
  );

  return canShowLines
    ? {
        rolling,
        setRolling,
        cumulative,
        setCumulative,
        prior: forSnapshot(prior, series.bookData),
      }
    : undefined;
}

export function useHistoryView(
  props: HistoryRequestProps,
  comparisonMode: ComparisonMode,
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
  const series = useChartSeries(props, showHistory, yearly);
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
  const lines = useLines(props, series, annual || (canCompareYears && !yearly));
  const count = useMemo(
    () =>
      annual && comparisonMode !== "previous"
        ? 0
        : priorWindows(overview).length,
    [overview, comparisonMode, annual],
  );
  const needsYears =
    canCompareYears && yearly && !!series.request.data?.points.length;
  const book = useComparisons(
    props,
    comparisonMode,
    count,
    needsYears && !series.option,
    series.bookData,
  );
  const scoped = useComparisons(
    props,
    series.option ? comparisonMode : "off",
    count,
    needsYears && !!series.option,
    series.bookData,
    series.selection,
  );
  const active = series.option ? scoped : book;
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
    discardReturn,
    onChange,
    lines,
    showHistory,
    canCompareYears,
    yearly,
    setYearly(value: boolean) {
      discardReturn();
      setYearly(value);
    },
    bookComparison: book.comparison,
    comparison:
      comparisonMode === "off"
        ? undefined
        : {
            mode: comparisonMode,
            request: active.comparison,
            scoped: !!series.option,
          },
    years: needsYears ? active.windows : undefined,
  };
}
