import { useMemo } from "react";
import { isHistoryScopedMetric } from "@/shared/reporting/history-scope";
import { annualSummary, sameHistorySnapshot } from "./annual-history";
import { historySummary } from "./summary";
import {
  combinePoints,
  resolveMetric,
  sameSeries,
  type ComparedMetric,
  type MetricSelection,
} from "./metric-comparison";
import {
  useReportHistory,
  type HistoryRequestProps,
} from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

type Request = ReturnType<typeof useReportHistory>;
type Source = {
  view: MetricSelection;
  request: Request;
  totals: Request;
  pickerOptions: ReportHistoryBatch["scopeOptions"];
};

function useMetricRequest(
  props: HistoryRequestProps,
  source: Source,
  item?: ComparedMetric,
) {
  const reuse = item && sameSeries(source.view, item);
  const selection =
    item?.available &&
    item.scope !== "total" &&
    isHistoryScopedMetric(item.metric)
      ? { metric: item.metric, scope: item.scope }
      : undefined;
  const request = useReportHistory(
    props,
    props.overview.multiYear ? "annual" : "report",
    selection,
    !!selection && !reuse,
  );
  return !item?.available
    ? undefined
    : item.scope === "total"
      ? source.totals
      : reuse
        ? source.request
        : request;
}

export function useMetricComparison(
  props: HistoryRequestProps,
  source: Source,
  selected?: MetricSelection[],
) {
  const { overview } = props;
  const { pickerOptions, totals } = source;
  const series = useMemo(
    () =>
      selected?.map((item) =>
        resolveMetric(item, pickerOptions, overview.hasCashAccounts),
      ),
    [selected, pickerOptions, overview.hasCashAccounts],
  );
  const first = useMetricRequest(props, source, series?.[0]);
  const second = useMetricRequest(props, source, series?.[1]);
  const third = useMetricRequest(props, source, series?.[2]);
  const base = totals.data;
  const a = first?.data,
    b = second?.data,
    c = third?.data;
  const data = useMemo(() => {
    if (!series || !base) return base;
    const batches = [a, b, c];
    if (
      batches.some(
        (batch) =>
          batch === null || (batch && !sameHistorySnapshot(base, batch)),
      )
    )
      return null;
    if (series.some((s, i) => s.available && !batches[i])) return undefined;
    const points = combinePoints(
      series,
      batches.map((batch) => batch?.points),
    );
    if (!points) return null;
    const metrics = series.map((item, index) => {
      const actuals = batches[index]?.points;
      if (!actuals?.length) return { ...item, summary: undefined };
      const { metric, option } = item;
      if (overview.multiYear) {
        const { amount, issue } = annualSummary(overview, actuals, item);
        return { ...item, summary: { amount: amount ?? 0, issue } };
      }
      const value = historySummary(overview, actuals, metric, option);
      return {
        ...item,
        summary: {
          amount: value.closingBalance ?? value.total,
          issue: value.issue,
        },
      };
    });
    return { ...base, points, metrics };
  }, [overview, series, base, a, b, c]);
  if (!series || !base) return totals;
  const failed = [first, second, third].find((request) => request?.error);
  return failed ?? { ...totals, data, loading: data === undefined };
}
