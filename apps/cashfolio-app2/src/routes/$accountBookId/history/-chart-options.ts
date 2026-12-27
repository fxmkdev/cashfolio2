import type { TFunction } from "i18next";
import { isAreaHistoryMetric } from "@/shared/reporting/history-metric";
import type { AgCartesianChartOptions } from "ag-charts-community";
import { createHistoryAreaSeries } from "@/components/charts/history-series";
import { createHistoryFlowSeries } from "./-chart-options-flow-series";
import {
  createHistoryCommonOptions,
  createHistorySeriesContext,
} from "./-chart-options-common";
import type { HistoryChartOptionsArgs } from "./-chart-options-types";

export {
  addRollingAverageMetricToChartData,
  mapHistoryPointsToChartData,
  prependOpeningBalanceChartDatum,
  rebaseHistoryChartDataCumulativeToVisibleRange,
  type HistoryChartDatum,
  type HistoryOpeningBalancePoint,
  type HistoryVisibleRange,
} from "./-chart-data";

export function createHistoryChartOptions(
  args: HistoryChartOptionsArgs,
  t: TFunction<string>,
): AgCartesianChartOptions {
  const context = createHistorySeriesContext(args, t);
  return {
    ...createHistoryCommonOptions(args, context),
    series: isAreaHistoryMetric(args.selectedMetric)
      ? [createHistoryAreaSeries(args, context)]
      : createHistoryFlowSeries(args, context),
  };
}
