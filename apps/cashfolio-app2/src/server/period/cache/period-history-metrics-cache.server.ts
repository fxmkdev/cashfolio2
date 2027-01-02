import { priceWork } from "../../valuation/history/scope.server";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import {
  historyPeriodGeneration,
  type HistoryCacheVersions,
} from "./history-cache-versions";
import { recordHistoryTiming } from "../../history-performance.server";
import { historyDeadlines } from "../history/history-deadlines.server";
import {
  createCacheFailureReporter,
  readValidatedMoneyCache,
} from "../../money-cache-read";
import {
  checkResourceBudget,
  createUserScopedSharedWork,
  isSharedResourceWork,
} from "../../resource-context.server";
import { getHistoryMetricsCacheEntryKey } from "../../../shared/accounts/book-cache-keys";
import { encodeMoneyCache } from "../../money-cache-codec";
import { getRedisClient } from "../../../redis.server";
import {
  BOOK_CACHE_TTL_SECONDS,
  getBookCacheNamespace,
  tryReadBookRevision,
} from "../../book-cache/context.server";
import { resolvePeriodCachePeriodKey } from "./period-cache.server";
import {
  loadPeriodHistoryPointMetricsWithCacheability,
  type PeriodHistoryPointMetrics,
  type HistoryValuationContext,
  type HistoryValuationMode,
} from "../history/period-history-point-metrics.server";
import type { HistoryMetricScopeFilter } from "../history/period-history-scopes.server";
import { isHistoryMetricsCacheEntry } from "./period-history-metrics-cache-validation";
import { rethrowResourceError } from "../../resource-error";

type MetricsInput = {
  accountBookId: string;
  period: string;
  metricScopeFilter?: HistoryMetricScopeFilter;
  valuationContext?: HistoryValuationContext;
};

type MetricsBatchInput = {
  valuationMode?: HistoryValuationMode;
  accountBookId: string;
  periods: string[];
  historyVersions?: HistoryCacheVersions;
  generation: string;
  metricScopeFilter?: HistoryMetricScopeFilter;
};
type RedisClient = NonNullable<Awaited<ReturnType<typeof getRedisClient>>>;

export type HistoryMetricsBatchStats = {
  cacheReadMs: number;
  hits: number;
  misses: number;
  uncacheablePoints: number;
};

const PERIOD_HISTORY_METRICS_CACHE_MAX_SERIALIZED_BYTES = 512 * 1024;

type MetricResult = {
  metrics: PeriodHistoryPointMetrics;
  validUntil: number;
  cacheable: boolean;
};

const runSharedLoad = createUserScopedSharedWork<MetricResult>();

const reportHistoryMetricsCacheReadFailure = createCacheFailureReporter(
  "Failed to read period history metrics cache entry; continuing uncached.",
);
const reportHistoryMetricsCacheWriteFailure = createCacheFailureReporter(
  "Failed to write period history metrics cache entry; continuing uncached.",
);

function getScopeKey(
  metricScopeFilter: HistoryMetricScopeFilter | undefined,
): string {
  if (!metricScopeFilter) {
    return "total";
  }

  return `${metricScopeFilter.breakdown ? "children:" : ""}${metricScopeFilter.metric}:${metricScopeFilter.scope}`;
}

export async function getOrLoadPeriodHistoryPointMetrics(
  args: MetricsInput,
): Promise<PeriodHistoryPointMetrics> {
  const redis = await getRedisClient();
  if (!redis) {
    const result = await loadPeriodHistoryPointMetricsWithCacheability({
      accountBookId: args.accountBookId,
      period: args.period,
      metricScopeFilter: args.metricScopeFilter,
      valuationContext: args.valuationContext,
    });
    return result.metrics;
  }

  const cacheEnv = getBookCacheNamespace();
  const generation = await tryReadBookRevision({
    accountBookId: args.accountBookId,
  });
  if (generation === null) {
    const result = await loadPeriodHistoryPointMetricsWithCacheability({
      accountBookId: args.accountBookId,
      period: args.period,
      metricScopeFilter: args.metricScopeFilter,
      valuationContext: args.valuationContext,
    });
    return result.metrics;
  }
  const periodCacheKey = await resolvePeriodCachePeriodKey({
    accountBookId: args.accountBookId,
    periodValue: args.period,
  });
  const cacheKey = getHistoryMetricsCacheEntryKey({
    cacheEnv,
    accountBookId: args.accountBookId,
    generation,
    periodCacheKey,
    scopeKey: getScopeKey(args.metricScopeFilter),
  });

  return (await loadMetricsAtRevision(args, { redis, generation, cacheKey }))
    .metrics;
}

async function readMetrics(
  read: () => Promise<string | null>,
): Promise<MetricResult | undefined> {
  const entry:
    (PeriodHistoryPointMetrics & { validUntil?: number }) | undefined =
    await readValidatedMoneyCache({
      read,
      maxBytes: PERIOD_HISTORY_METRICS_CACHE_MAX_SERIALIZED_BYTES,
      validate: isHistoryMetricsCacheEntry,
      reportFailure: reportHistoryMetricsCacheReadFailure,
    });
  if (!entry) return;
  const { validUntil, ...metrics } = entry;
  const now = Date.now();
  if (
    validUntil !== undefined &&
    (!Number.isSafeInteger(validUntil) ||
      validUntil <= now ||
      validUntil > now + BOOK_CACHE_TTL_SECONDS * 1000)
  )
    return;
  // Entries without an expiry are valid Redis hits but cannot seed browser reuse.
  return { metrics, validUntil: validUntil ?? 0, cacheable: true };
}

function createBatchStats(): HistoryMetricsBatchStats {
  return {
    cacheReadMs: 0,
    hits: 0,
    misses: 0,
    uncacheablePoints: 0,
  };
}

async function readBatchEntries(
  args: MetricsBatchInput,
  redis: RedisClient | null,
) {
  const cacheEnv = redis ? getBookCacheNamespace() : "";
  const keys = await Promise.all(
    args.periods.map(async (period) =>
      getHistoryMetricsCacheEntryKey({
        cacheEnv,
        accountBookId: args.accountBookId,
        generation: historyPeriodGeneration(
          period,
          args.generation,
          args.historyVersions,
        ),
        periodCacheKey: await resolvePeriodCachePeriodKey({
          accountBookId: args.accountBookId,
          periodValue: period,
        }),
        // Scope eligibility differs between ordinary and annual reports.
        scopeKey:
          (args.valuationMode ? args.valuationMode + ":" : "") +
          getScopeKey(args.metricScopeFilter),
      }),
    ),
  );
  let encoded: (string | null)[] = [];
  if (redis && keys.length) {
    try {
      checkResourceBudget();
      encoded = await redis.mGet(keys);
      checkResourceBudget();
    } catch (error) {
      rethrowResourceError(error);
      reportHistoryMetricsCacheReadFailure(error);
    }
  }
  const cached = await Promise.all(
    keys.map((_key, index) => readMetrics(async () => encoded[index] ?? null)),
  );
  return { keys, cached };
}

async function loadBatchMiss(
  input: MetricsInput & {
    baseData?: PeriodBaseData;
    valuationMode?: HistoryValuationMode;
  },
  options: {
    redis: RedisClient | null;
    generation: string;
    cacheKey: string;
  },
) {
  if (options.redis)
    return loadMetricsAtRevision(input, {
      ...options,
      redis: options.redis,
    });
  const { browserExpiry } = historyDeadlines(
    new Date(),
    priceWork.getStore()?.publication,
  );
  const result = await loadPeriodHistoryPointMetricsWithCacheability(input);
  return {
    metrics: result.metrics,
    cacheable: result.cacheableFromPermanentValuationCache,
    validUntil: result.cacheableFromPermanentValuationCache ? browserExpiry : 0,
  };
}

/** The revision must come from the authorized batch's database context. */
export async function readPeriodHistoryMetricsBatch(args: MetricsBatchInput) {
  const stats = createBatchStats();
  const started = performance.now();
  const redis = await getRedisClient();
  const { keys, cached } = await readBatchEntries(args, redis);
  stats.hits = cached.filter((value) => value !== undefined).length;
  stats.misses = args.periods.length - stats.hits;
  stats.cacheReadMs = performance.now() - started;
  const indexByPeriod = new Map(
    args.periods.map((period, index) => [period, index]),
  );
  let validUntil = historyDeadlines(
    new Date(),
    priceWork.getStore()?.publication,
  ).browserExpiry;
  return {
    stats,
    missingPeriods: new Set(args.periods.filter((_, index) => !cached[index])),
    get validUntil() {
      return validUntil;
    },
    async load(
      input: MetricsInput,
      baseData?: PeriodBaseData,
    ): Promise<PeriodHistoryPointMetrics> {
      const index = indexByPeriod.get(input.period);
      if (
        index === undefined ||
        input.accountBookId !== args.accountBookId ||
        (baseData &&
          (baseData.accountBookId !== args.accountBookId ||
            baseData.periodValue !== input.period))
      )
        throw new Error("History point is outside its cache batch.");
      const result =
        cached[index] ??
        (await loadBatchMiss(
          { ...input, baseData, valuationMode: args.valuationMode },
          {
            redis,
            generation: args.generation,
            cacheKey: keys[index],
          },
        ));
      if (!result.cacheable) stats.uncacheablePoints++;
      validUntil = Math.min(validUntil, result.validUntil);
      return result.metrics;
    },
  };
}

async function loadMetricsAtRevision(
  args: MetricsInput & {
    baseData?: PeriodBaseData;
    valuationMode?: HistoryValuationMode;
  },
  options: {
    redis: RedisClient;
    generation: string;
    cacheKey: string;
  },
): Promise<MetricResult> {
  const { redis, generation, cacheKey } = options;

  // A request following publication must not subscribe to a job that is
  // still calculating with yesterday's cutoff, even for the same revision.
  const { publication, metricExpiry: validUntil } = historyDeadlines(
    new Date(),
    priceWork.getStore()?.publication,
  );
  // A stable historical key may span multiple book revisions. Only completed
  // entries can be reused across them, never a calculation still in progress.
  const load = async () => {
    // A concurrent request may have filled a miss after the batch MGET.
    const cached = await readMetrics(() => redis.get(cacheKey));
    if (cached !== undefined) return cached;

    const result = await loadPeriodHistoryPointMetricsWithCacheability({
      accountBookId: args.accountBookId,
      period: args.period,
      metricScopeFilter: args.metricScopeFilter,
      baseData: args.baseData,
      valuationMode: args.valuationMode,
      valuationContext: isSharedResourceWork()
        ? undefined
        : args.valuationContext,
    });

    if (!result.cacheableFromPermanentValuationCache) {
      return { metrics: result.metrics, cacheable: false, validUntil: 0 };
    }

    // Calculation may outlive a mutation. Never publish under an older revision.
    if (
      (await tryReadBookRevision({
        accountBookId: args.accountBookId,
      })) !== generation ||
      validUntil <= Date.now()
    ) {
      return { metrics: result.metrics, cacheable: true, validUntil: 0 };
    }

    try {
      const started = performance.now();
      const serialized = JSON.stringify(
        encodeMoneyCache({ ...result.metrics, validUntil }),
      );
      recordHistoryTiming("metricSerialization", started);
      if (
        Buffer.byteLength(serialized, "utf8") <=
        PERIOD_HISTORY_METRICS_CACHE_MAX_SERIALIZED_BYTES
      ) {
        checkResourceBudget();
        await redis.setEx(cacheKey, BOOK_CACHE_TTL_SECONDS, serialized);
      }
    } catch (error) {
      reportHistoryMetricsCacheWriteFailure(error);
    }

    return { metrics: result.metrics, cacheable: true, validUntil };
  };
  // An annual cursor owns its quote queue. Sharing the calculation would
  // share a pending result across unrelated cursors and attempt ledgers.
  return priceWork.getStore()
    ? load()
    : runSharedLoad(`${cacheKey}:${generation}:${publication}`, load);
}
