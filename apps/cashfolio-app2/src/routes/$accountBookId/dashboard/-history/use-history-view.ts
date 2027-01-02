import { isChosenComparison } from "@/shared/reporting/comparison-calendar";
import { useMetricComparison } from "./use-metric-comparison";
import { sameSeries, type MetricSelection } from "./metric-comparison";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useHistoryScopeLabels } from "@/hooks/use-report-labels";
import {
  DEFAULT_HISTORY_METRIC,
  isAreaHistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import type { ComparisonMode } from "../-selector/-page-session-state";
import type { ReportHistoryBatch } from "./monthly-history";
import type {
  HistoryNavigation,
  HistoryReturn,
  ReportSelection,
} from "./point-navigation";
import { monthlySeries, sameHistorySnapshot } from "./annual-history";
import { priorWindows } from "./yearly-history";
import {
  useReportHistory,
  type HistoryRequestProps,
} from "./use-report-history";

type ReportHistoryView = ReportSelection & { resetForPeriod?: string };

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
  const windows = forSnapshot(
    useReportHistory(
      props,
      useSingleMonth ? "previousMonth" : "comparison",
      selection,
      count > 0 &&
        (comparisonMode === "previous" || comparisonMode === "average"),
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
  };
}

// Historical ancestors belong to the card's picker only. The report grid
// must continue to offer Show History for the report's own categories.
function usePickerOptions(
  options: ReportHistoryBatch["scopeOptions"],
  metric: ReportSelection["metric"],
  categories: ReportSelection["categories"],
) {
  const path = useHistoryScopeLabels(
    useMemo(
      () =>
        categories && (metric === "income" || metric === "expenses")
          ? { ...emptyOptions, [metric]: categories.path }
          : emptyOptions,
      [metric, categories],
    ),
  );
  return useMemo(() => {
    if (metric !== "income" && metric !== "expenses") return options;
    if (!path[metric].length) return options;
    const known = new Set(options[metric].map((o) => o.value));
    const extra = path[metric].filter((o) => !known.has(o.value));
    return extra.length
      ? { ...options, [metric]: [...options[metric], ...extra] }
      : options;
  }, [options, path, metric]);
}

function useChartSeries(
  props: HistoryRequestProps,
  showHistory: boolean,
  selectedMetrics?: MetricSelection[],
) {
  const [view, onChange] = useState<ReportHistoryView>({
    metric: DEFAULT_HISTORY_METRIC,
    scope: "total",
  });
  const { metric, scope, resetForPeriod } = view;
  const kind = props.overview.multiYear ? "annual" : "report";
  const totals = useReportHistory(props, kind, undefined, showHistory);
  const data = totals.data;
  const snapshot = JSON.stringify([
    props.accountBookId,
    props.locale,
    props.overview.selectedPeriodValue,
    props.overview.periodDateRange,
    data?.revision,
    data?.referenceCurrency,
    data?.freshness?.userId,
    data?.freshness?.utcDay,
    data?.freshness?.publication,
  ]);
  const categories =
    view.categories?.snapshot === snapshot ? view.categories : undefined;
  const options = useHistoryScopeLabels(data?.scopeOptions ?? emptyOptions);
  const pickerOptions = usePickerOptions(options, metric, categories);
  const selection =
    isHistoryScopedMetric(metric) && scope !== "total"
      ? { metric, scope }
      : undefined;
  const option =
    selection &&
    pickerOptions[selection.metric].find((item) => item.value === scope);
  const path: HistoryScopeOption[] = [];
  if (metric === "income" || metric === "expenses") {
    let current = option;
    while (current && path.length < pickerOptions[metric].length) {
      path.unshift(current);
      const parent = current.parentValue;
      current = parent
        ? pickerOptions[metric].find((o) => o.value === parent)
        : undefined;
    }
  }
  // Keep the original selection for Stop Comparing, but only load it if visible.
  const needsSeries =
    !!option &&
    (!selectedMetrics ||
      selectedMetrics.some((item) => sameSeries(item, view)));
  const scoped = useReportHistory(props, kind, selection, needsSeries);
  // Anchor all reads to the original book data. A scope and its comparison
  // can both arrive after a new price publication.
  const request = needsSeries ? forSnapshot(scoped, totals.data) : totals;

  // Bounded History batches can echo an absent scope. Check the period's
  // options before requesting it or showing its label.
  const missing = !!(!selectedMetrics && totals.data && selection && !option);
  const period = props.overview.selectedPeriodValue;
  useEffect(() => {
    if (missing) onChange({ metric, scope: "total", resetForPeriod: period });
  }, [missing, metric, period, onChange]);

  if (resetForPeriod && resetForPeriod !== period)
    onChange({ metric, scope: "total" });
  return {
    view,
    snapshot,
    path,
    breakdown: !!categories?.breakdown,
    onChange,
    request,
    totals,
    bookData: totals.data,
    options,
    pickerOptions,
    hasHistory: !!totals.data?.points.length,
    option,
    selection,
    showFallback: resetForPeriod === period,
  };
}

function useLines(
  props: HistoryRequestProps,
  series: ReturnType<typeof useChartSeries>,
  yearly: boolean,
) {
  const [rolling, setRolling] = useState(false);
  const [cumulative, setCumulative] = useState(false);
  const { overview } = props;
  const first =
    overview.minBookingDate > overview.periodDateRange.from
      ? overview.minBookingDate
      : overview.periodDateRange.from;
  const size = yearly ? 4 : 7;
  const canAccumulate =
    first.slice(0, size) !== overview.periodDateRange.to.slice(0, size);
  if (
    // Reserve the hidden button in the wrapping header until the view resolves.
    series.request.data?.points.length === 0 ||
    isAreaHistoryMetric(series.view.metric) ||
    (series.view.metric === "cashFlow" && !overview.hasCashAccounts)
  )
    return;
  return {
    rolling,
    setRolling,
    cumulative: cumulative && canAccumulate,
    setCumulative,
    canAccumulate,
  };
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
  const [grouping, setYearly] = useState<boolean>();
  const yearly = grouping ?? (annual && !monthlySeries(overview));
  const [selectedMetrics, setSelectedMetrics] = useState<MetricSelection[]>();
  const series = useChartSeries(props, showHistory, selectedMetrics);
  const metricRequest = useMetricComparison(props, series, selectedMetrics);
  // A drill into another Period reuses this component. Apply a snapshot only
  // on return, so ordinary header changes keep the user's latest view.
  const [previousReturn, setPreviousReturn] = useState<HistoryReturn>();
  const [pendingReturn, setPendingReturn] = useState<HistoryReturn>();
  const clearPendingReturn = useCallback(() => setPendingReturn(undefined), []);
  if (previousReturn !== restore) {
    setPreviousReturn(restore);
    setPendingReturn(restore);
    if (restore) {
      setSelectedMetrics(undefined);
      series.onChange(restore.view);
      setYearly(restore.yearly);
    }
  }
  const lines = useLines(props, series, yearly);
  const count = useMemo(
    () =>
      annual && comparisonMode !== "previous"
        ? 0
        : priorWindows(overview).length,
    [overview, comparisonMode, annual],
  );
  const book = useComparisons(props, comparisonMode, count, series.bookData);
  const scoped = useComparisons(
    props,
    series.option && !selectedMetrics ? comparisonMode : "off",
    count,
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
    (view: ReportSelection) => {
      discardReturn();
      setSelectedMetrics(undefined);
      changeView(view);
    },
    [discardReturn, changeView],
  );
  return {
    ...series,
    selectedMetrics,
    setMetrics(next?: MetricSelection[]) {
      discardReturn();
      setSelectedMetrics(next);
    },
    request: selectedMetrics ? metricRequest : series.request,
    onPickerChange(next: ReportSelection) {
      // The tree submits IDs only. Keep the verified path for a historical
      // parent, otherwise the next render would fall back to the book total.
      const index =
        series.view.metric === next.metric
          ? series.path.findIndex((node) => node.value === next.scope)
          : -1;
      if (index < 0) return onChange(next);
      onChange({
        ...next,
        categories: {
          snapshot: series.snapshot,
          path: series.path.slice(0, index + 1),
          breakdown: false,
        },
      });
    },
    pendingReturn,
    clearPendingReturn,
    discardReturn,
    onChange,
    lines: series.breakdown ? undefined : lines,
    showHistory,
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
  };
}
