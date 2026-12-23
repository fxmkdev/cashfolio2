import { timeHistoryOperation } from "../../history-performance.server";
import {
  loadPeriodHistoryPoint,
  type PeriodHistoryPointContext,
} from "./period-history-point.server";
import { loadHistoryOpeningBalancePoint } from "./period-history-opening-balance.server";
import type { HistoryInput } from "./period-history-input";
import type { HistoryMetricScopeFilter } from "./period-history-scopes.server";
import type { HistoryValuationContext } from "./period-history-point-metrics.server";
import { mapWithConcurrencyLimit } from "../../concurrency.server";
import { readPeriodHistoryMetricsBatch } from "../cache/period-history-metrics-cache.server";
import { HISTORY_SNAPSHOT_LIMIT } from "../base-data/period-base-data-loader.server";
import { getOrLoadHistoryBaseData } from "../cache/period-base-data-cache.server";

export function getHistoryMetricScopeFilter(
  data: HistoryInput,
): HistoryMetricScopeFilter | undefined {
  if (data.scopedMetric === "cashFlow" && data.cashFlowScope !== "total") {
    return {
      metric: "cashFlow" as const,
      scope: data.cashFlowScope,
    };
  }
  if (data.scopedMetric === "income" && data.incomeScope !== "total") {
    return {
      metric: "income" as const,
      scope: data.incomeScope,
    };
  }
  if (data.scopedMetric === "expenses" && data.expenseScope !== "total") {
    return {
      metric: "expenses" as const,
      scope: data.expenseScope,
    };
  }
  if (data.scopedMetric === "gainsLosses" && data.gainLossScope !== "total") {
    return {
      metric: "gainsLosses" as const,
      scope: data.gainLossScope,
    };
  }
  if (data.scopedMetric === "netWorth" && data.netWorthScope !== "total") {
    return { metric: "netWorth" as const, scope: data.netWorthScope };
  }
  return undefined;
}

type HistoryBatchInput = {
  data: HistoryInput;
  context: PeriodHistoryPointContext;
  periodValues: string[];
  nextBefore?: string;
  activeMetricScopeFilter?: HistoryMetricScopeFilter;
};

export async function loadHistoryBatchPoints(args: HistoryBatchInput) {
  const { data, context, periodValues, activeMetricScopeFilter } = args;
  let openingCacheable = true;
  const metrics = await readPeriodHistoryMetricsBatch({
    accountBookId: data.accountBookId,
    periods: periodValues,
    generation: context.revision,
    metricScopeFilter: activeMetricScopeFilter,
  });
  const openingBalancePoint = args.nextBefore
    ? null
    : await timeHistoryOperation("openingBalance", () =>
        loadHistoryOpeningBalancePoint({
          onUncacheable: () => {
            openingCacheable = false;
          },
          accountBookId: data.accountBookId,
          accountBookStartDate: context.accountBookStartDate,
          referenceCurrency: context.referenceCurrency,
          metricScopeFilter:
            activeMetricScopeFilter?.metric === "netWorth"
              ? activeMetricScopeFilter
              : undefined,
        }),
      );

  const loadedPoints = await loadPoints(args, metrics);
  return {
    loadedPoints,
    openingBalancePoint,
    stats: metrics.stats,
    validUntil: openingCacheable ? metrics.validUntil : 0,
  };
}
export type LoadedHistoryBatch = Awaited<
  ReturnType<typeof loadHistoryBatchPoints>
>;

async function loadPoints(
  { data, context, periodValues, activeMetricScopeFilter }: HistoryBatchInput,
  metrics: Awaited<ReturnType<typeof readPeriodHistoryMetricsBatch>>,
) {
  const valuationContext: HistoryValuationContext = {
    exchangeRateByKey: new Map(),
  };
  const loadedPoints = [];
  // Yearly queries already fill multiple transaction pages per point. Keep
  // their independent workers and the warm path free of window barriers.
  const batchMonths = data.granularity === "month" && metrics.stats.misses > 1;
  const windowSize = batchMonths ? HISTORY_SNAPSHOT_LIMIT : periodValues.length;
  for (let start = 0; start < periodValues.length; start += windowSize) {
    const periods = periodValues.slice(start, start + windowSize);
    const baseData =
      batchMonths &&
      periods.length > 1 &&
      periods.every((period) => metrics.missingPeriods.has(period))
        ? await timeHistoryOperation("baseData", () =>
            getOrLoadHistoryBaseData({
              accountBookId: data.accountBookId,
              periods,
              generation: context.revision,
            }),
          )
        : undefined;
    loadedPoints.push(
      ...(await mapWithConcurrencyLimit(
        periods,
        HISTORY_SNAPSHOT_LIMIT,
        (periodValue, index) =>
          loadPeriodHistoryPoint({
            accountBookId: data.accountBookId,
            period: periodValue,
            context,
            metricScopeFilter: activeMetricScopeFilter,
            valuationContext,
            locale: data.locale,
            metricsLoader: (input) => metrics.load(input, baseData?.[index]),
          }),
      )),
    );
  }

  return loadedPoints;
}
