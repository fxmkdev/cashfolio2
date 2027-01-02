import { timeHistoryOperation } from "../../history-performance.server";
import {
  loadPeriodHistoryPoint,
  type PeriodHistoryPointContext,
} from "./period-history-point.server";
import { loadHistoryOpeningBalancePoint } from "./period-history-opening-balance.server";
import type { HistoryInput } from "./period-history-input";
import type { HistoryMetricScopeFilter } from "./period-history-scopes.server";
import {
  loadPeriodHistoryPointMetrics,
  type HistoryValuationContext,
} from "./period-history-point-metrics.server";
import { mapWithConcurrencyLimit } from "../../concurrency.server";
import { readPeriodHistoryMetricsBatch } from "../cache/period-history-metrics-cache.server";
import {
  HISTORY_SNAPSHOT_LIMIT,
  loadPeriodBaseDataSnapshots,
} from "../base-data/period-base-data-loader.server";
import { getOrLoadHistoryBaseData } from "../cache/period-base-data-cache.server";

export function getHistoryMetricScopeFilter(
  data: HistoryInput,
): HistoryMetricScopeFilter | undefined {
  if (
    data.breakdown &&
    (data.scopedMetric === "income" || data.scopedMetric === "expenses")
  ) {
    return {
      metric: data.scopedMetric,
      scope:
        data.scopedMetric === "income" ? data.incomeScope : data.expenseScope,
      breakdown: true,
    };
  }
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
  cutoffs?: Date[];
  nextBefore?: string;
  activeMetricScopeFilter?: HistoryMetricScopeFilter;
};

function valuationMode(data: HistoryInput) {
  return data.annualReport
    ? "annual"
    : data.includeValuation
      ? "embedded"
      : undefined;
}

// Partial months and years must bypass full-period base data and metrics caches.
async function loadPartialPeriods(args: HistoryBatchInput, cutoffs: Date[]) {
  const { data, context, activeMetricScopeFilter, periodValues } = args;
  const valuationContext: HistoryValuationContext = {
    exchangeRateByKey: new Map(),
  };
  const loadedPoints = await mapWithConcurrencyLimit(
    periodValues,
    HISTORY_SNAPSHOT_LIMIT,
    async (period, index) => {
      const [{ data: baseData }] = await loadPeriodBaseDataSnapshots({
        accountBookId: data.accountBookId,
        periods: [period],
        expectedRevision: context.revision,
        comparisonEnd: cutoffs[index],
      });
      const metrics = await loadPeriodHistoryPointMetrics({
        accountBookId: data.accountBookId,
        valuationMode: valuationMode(data),
        baseData,
        valuationContext,
        metricScopeFilter: activeMetricScopeFilter,
      });
      return {
        ...metrics,
        selectedPeriodValue: period,
        selectedPeriodLabel: period,
        selectedPeriodEnd: baseData.selection.to,
      };
    },
  );
  return { loadedPoints, openingBalancePoint: null, validUntil: 0, stats: {} };
}

export async function loadHistoryBatchPoints(args: HistoryBatchInput) {
  if (args.cutoffs) return loadPartialPeriods(args, args.cutoffs);
  const { data, context, periodValues, activeMetricScopeFilter } = args;
  let openingCacheable = true;
  const metrics = await readPeriodHistoryMetricsBatch({
    accountBookId: data.accountBookId,
    periods: periodValues,
    valuationMode: valuationMode(data),
    generation: context.revision,
    historyVersions: context.historyVersions,
    metricScopeFilter: activeMetricScopeFilter,
  });
  const openingBalancePoint =
    args.nextBefore || data.comparisonPeriod || data.annualReport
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

// Only shared snapshots need a barrier. Keep adjacent independent windows
// together so a slow miss cannot stall workers that already finished a hit.
function pointWindows(
  periods: string[],
  granularity: HistoryInput["granularity"],
  missing: ReadonlySet<string>,
) {
  if (granularity === "year" || missing.size < 2)
    return [{ periods, prefetch: false }];

  const windows: { periods: string[]; prefetch: boolean }[] = [];
  for (let i = 0; i < periods.length; i += HISTORY_SNAPSHOT_LIMIT) {
    const group = periods.slice(i, i + HISTORY_SNAPSHOT_LIMIT);
    const prefetch =
      group.length > 1 && group.every((period) => missing.has(period));
    const previous = windows.at(-1);
    if (!prefetch && previous && !previous.prefetch)
      previous.periods.push(...group);
    else windows.push({ periods: group, prefetch });
  }
  return windows;
}

async function loadPoints(
  { data, context, periodValues, activeMetricScopeFilter }: HistoryBatchInput,
  metrics: Awaited<ReturnType<typeof readPeriodHistoryMetricsBatch>>,
) {
  const valuationContext: HistoryValuationContext = {
    exchangeRateByKey: new Map(),
  };
  const loadedPoints = [];
  for (const { periods, prefetch } of pointWindows(
    periodValues,
    data.granularity,
    metrics.missingPeriods,
  )) {
    const baseData = prefetch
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
