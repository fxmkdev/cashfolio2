import {
  recordHistoryTiming,
  timeHistoryOperation,
} from "../../history-performance.server";
import { isPeriodBaseDataCacheEntry } from "./period-base-data-cache-validation";
import {
  createCacheFailureReporter,
  readValidatedMoneyCache,
} from "../../money-cache-read";
import {
  checkResourceBudget,
  createUserScopedSharedWork,
  failResourceRequest,
} from "../../resource-context.server";
import { ResourceLimitError } from "../../resource-error";
import {
  PERIOD_BASE_CACHE_ENTRY_PREFIX,
  getPeriodBaseCacheEntryKey,
  getPeriodBaseCacheIndexKey,
} from "../../../shared/accounts/book-cache-keys";
import { encodeMoneyCache } from "../../money-cache-codec";
import { getRedisClient } from "../../../redis.server";
import { normalizePeriodValue } from "../../../shared/reporting/period";
import {
  loadPeriodBaseDataUncached,
  loadPeriodBaseDataSnapshots,
  type PeriodBaseData,
} from "../base-data/period-base-data-loader.server";
import {
  PERIOD_CACHE_TTL_SECONDS,
  getPeriodCacheEnvOrThrowWhenRedisAvailable,
  getPeriodCacheGeneration,
  getPeriodCacheGenerationKey,
  getPeriodInflightCacheKey,
  resolvePeriodCachePeriodKey,
} from "./period-cache.server";

const PERIOD_BASE_CACHE_MAX_SERIALIZED_BYTES = 2 * 1024 * 1024;

const reportPeriodBaseCacheReadFailure = createCacheFailureReporter(
  "Failed to read period base-data cache entry; continuing uncached.",
);
const reportPeriodBaseCacheWriteFailure = createCacheFailureReporter(
  "Failed to write period base-data cache entry; continuing uncached.",
);
const reportPeriodBaseCacheInvalidationFailure = createCacheFailureReporter(
  "Failed to clean up obsolete period cache entries; database revision still enforces invalidation.",
);

const runSharedLoad = createUserScopedSharedWork<PeriodBaseData[]>();

export type { PeriodBaseData };
export async function getOrLoadPeriodBaseData(args: {
  accountBookId: string;
  period?: unknown;
  includeFlow?: boolean;
}): Promise<PeriodBaseData> {
  const periodValue = normalizePeriodValue(args.period);
  const inflightPeriodKey = getPeriodInflightCacheKey(periodValue);
  const loadUncached = () =>
    loadPeriodBaseDataUncached({
      includeFlow: args.includeFlow,
      accountBookId: args.accountBookId,
      period: periodValue,
    });
  const redis = await getRedisClient();
  if (!redis) {
    return loadUncached();
  }

  const cacheEnv = getPeriodCacheEnvOrThrowWhenRedisAvailable();
  // Read the committed database revision before joining an inflight load. A
  // process that missed Redis cleanup must never join a pre-mutation promise.
  const generation = await getPeriodCacheGeneration({
    accountBookId: args.accountBookId,
  });
  if (generation === null) {
    return loadUncached();
  }
  const [data] = await loadCachedPeriods({
    accountBookId: args.accountBookId,
    periods: [periodValue],
    periodKeys: [inflightPeriodKey],
    includeFlow: args.includeFlow,
    redis,
    cacheEnv,
    generation,
  });
  return data;
}

type CacheContext = {
  includeFlow?: boolean;
  accountBookId: string;
  cacheEnv: string;
  generation: string;
  redis: NonNullable<Awaited<ReturnType<typeof getRedisClient>>>;
};

async function readEntry(
  { accountBookId, cacheEnv, generation, redis, includeFlow }: CacheContext,
  periodValue: string,
) {
  const periodCacheKey = await resolvePeriodCachePeriodKey({
    accountBookId,
    periodValue,
  });
  const entryKey = getPeriodBaseCacheEntryKey({
    cacheEnv,
    accountBookId,
    generation,
    periodCacheKey: includeFlow ? periodCacheKey + ":report" : periodCacheKey,
  });

  const cached = await timeHistoryOperation("baseCacheRead", () =>
    readValidatedMoneyCache({
      read: () => redis.get(entryKey),
      maxBytes: PERIOD_BASE_CACHE_MAX_SERIALIZED_BYTES,
      validate: (value: unknown): value is PeriodBaseData =>
        isPeriodBaseDataCacheEntry(value) &&
        value.accountBookId === accountBookId &&
        (!includeFlow || value.flowOpening?.revision === generation) &&
        value.periodValue === periodValue,
      reportFailure: reportPeriodBaseCacheReadFailure,
    }),
  );

  return { entryKey, cached };
}

async function writeEntry(
  { accountBookId, cacheEnv, generation, redis }: CacheContext,
  entryKey: string,
  loaded: PeriodBaseData,
) {
  try {
    const started = performance.now();
    const encoded = encodeMoneyCache(loaded);
    const serialized = JSON.stringify(encoded);
    recordHistoryTiming("baseSerialization", started);
    if (
      Buffer.byteLength(serialized, "utf8") <=
      PERIOD_BASE_CACHE_MAX_SERIALIZED_BYTES
    ) {
      const indexKey = getPeriodBaseCacheIndexKey({
        cacheEnv,
        accountBookId,
        generation,
      });
      checkResourceBudget();
      await redis.setEx(entryKey, PERIOD_CACHE_TTL_SECONDS, serialized);
      checkResourceBudget();
      await redis.sAdd(indexKey, entryKey);
      checkResourceBudget();
      await redis.expire(indexKey, PERIOD_CACHE_TTL_SECONDS);
      // This pointer is only a cleanup hint. Readers use the DB revision.
      checkResourceBudget();
      await redis.set(
        getPeriodCacheGenerationKey({
          cacheEnv,
          accountBookId,
        }),
        generation,
        { NX: true },
      );
    }
  } catch (error) {
    reportPeriodBaseCacheWriteFailure(error);
  }
}

/** History supplies adjacent explicit periods from the authorized window. */
export async function getOrLoadHistoryBaseData(args: {
  accountBookId: string;
  periods: string[];
  generation: string;
}) {
  const periodKeys = args.periods.map(getPeriodInflightCacheKey);
  const redis = await getRedisClient();
  if (!redis) {
    const snapshots = await loadPeriodBaseDataSnapshots({
      ...args,
      expectedRevision: args.generation,
    });
    return snapshots.map((snapshot) => snapshot.data);
  }
  try {
    return await loadCachedPeriods({
      ...args,
      periodKeys,
      redis,
      cacheEnv: getPeriodCacheEnvOrThrowWhenRedisAvailable(),
      expectedRevision: args.generation,
    });
  } catch (error) {
    // Shared reads have a detached budget. Mark each subscribing request
    // before RPC serializes the error so its HTTP status and headers survive.
    if (error instanceof ResourceLimitError) failResourceRequest(error);
    throw error;
  }
}

async function loadCachedPeriods(
  args: CacheContext & {
    periods: string[];
    periodKeys: string[];
    expectedRevision?: string;
  },
) {
  const { accountBookId, cacheEnv, generation, periods } = args;
  const inflightKey = JSON.stringify([
    PERIOD_BASE_CACHE_ENTRY_PREFIX,
    cacheEnv,
    accountBookId,
    generation,
    args.expectedRevision,
    !!args.includeFlow,
    args.periodKeys,
  ]);
  return runSharedLoad(inflightKey, async () => {
    const entries = await Promise.all(
      periods.map((period) => readEntry(args, period)),
    );
    const results: PeriodBaseData[] = [];
    // Split at hits so a sparse miss never expands to a scan of cached periods.
    for (let i = 0; i < entries.length;) {
      const hit = entries[i].cached;
      if (hit) {
        results.push(hit);
        i++;
        continue;
      }
      let end = i + 1;
      while (end < entries.length && !entries[end].cached) end++;
      const snapshots = await loadPeriodBaseDataSnapshots({
        accountBookId,
        periods: periods.slice(i, end),
        expectedRevision: args.expectedRevision,
        includeFlow: args.includeFlow,
      });
      await Promise.all(
        snapshots.map(async ({ revision, data }, offset) => {
          if (revision === generation)
            await writeEntry(args, entries[i + offset].entryKey, data);
        }),
      );
      results.push(...snapshots.map((snapshot) => snapshot.data));
      i = end;
    }
    return results;
  });
}

export async function invalidatePeriodBaseDataCacheForAccountBook(
  accountBookId: string,
): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis) {
      return;
    }
    const cacheEnv = getPeriodCacheEnvOrThrowWhenRedisAvailable();
    const generationKey = getPeriodCacheGenerationKey({
      cacheEnv,
      accountBookId,
    });
    const previousGeneration = (await redis.get(generationKey)) ?? "0";
    const generation = await getPeriodCacheGeneration({ accountBookId });
    if (generation === null) {
      return;
    }
    // Publish the cleanup hint before deleting obsolete entries. Even if any
    // Redis command fails, the committed DB revision already invalidated them.
    checkResourceBudget();
    await redis.set(generationKey, generation);
    const indexKey = getPeriodBaseCacheIndexKey({
      cacheEnv,
      accountBookId,
      generation: previousGeneration,
    });
    const members = await redis.sMembers(indexKey);
    if (members.length > 0) {
      checkResourceBudget();
      await redis.del([...members, indexKey]);
    } else {
      checkResourceBudget();
      await redis.del(indexKey);
    }
  } catch (error) {
    reportPeriodBaseCacheInvalidationFailure(error);
  }
}
