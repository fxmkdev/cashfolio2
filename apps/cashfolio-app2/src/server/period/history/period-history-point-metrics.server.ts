import {
  recordHistoryTiming,
  timeHistoryOperation,
} from "../../history-performance.server";
import { getOrLoadPeriodBaseData } from "../cache/period-base-data-cache.server";
import { loadHistoryPointValuations } from "./period-history-point-metrics-valuation.server";
import {
  assembleHistoryPointMetrics,
  createEmptyHistoryPointMetrics,
} from "./period-history-point-metrics-assembly.server";
import type {
  HistoryPointMetricsInput,
  PeriodHistoryPointMetrics,
  PeriodHistoryPointMetricsResult,
} from "./period-history-point-metrics-types";

export type {
  PeriodHistoryPointMetrics,
  HistoryValuationContext,
  HistoryValuationMode,
  PeriodHistoryPointMetricsResult,
} from "./period-history-point-metrics-types";

export async function loadPeriodHistoryPointMetrics(
  args: HistoryPointMetricsInput,
): Promise<PeriodHistoryPointMetrics> {
  const result = await loadPeriodHistoryPointMetricsWithCacheability(args);
  return result.metrics;
}

export async function loadPeriodHistoryPointMetricsWithCacheability(
  args: HistoryPointMetricsInput,
): Promise<PeriodHistoryPointMetricsResult> {
  const baseData =
    args.baseData ??
    (await timeHistoryOperation("baseData", () =>
      getOrLoadPeriodBaseData({
        accountBookId: args.accountBookId,
        period: args.period,
      }),
    ));
  if (baseData.selection.isBeforeAccountBookStart)
    return createEmptyHistoryPointMetrics(Boolean(args.metricScopeFilter));
  const valuations = await timeHistoryOperation("valuation", () =>
    loadHistoryPointValuations({
      baseData,
      valuationContext: args.valuationContext,
      includeValuation: !!args.valuationMode,
    }),
  );
  const started = performance.now();
  const result = assembleHistoryPointMetrics({
    annualReport: args.valuationMode === "annual",
    baseData,
    valuations,
    metricScopeFilter: args.metricScopeFilter,
  });
  recordHistoryTiming("assembly", started);
  return result;
}
