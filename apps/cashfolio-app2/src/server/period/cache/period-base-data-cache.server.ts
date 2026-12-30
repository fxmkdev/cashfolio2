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
  getPeriodCacheGenerationKey,
} from "../../../shared/accounts/book-cache-keys";
import { encodeMoneyCache } from "../../money-cache-codec";
import { getRedisClient } from "../../../redis.server";
import { parseMultiYearRequest } from "../../../shared/reporting/multi-year-period";
import {
  normalizePeriodValue,
  parseRollingPeriod,
  parseExplicitYearPeriod,
  PERIOD_PRESET_YTD,
  PERIOD_PRESET_LAST_YEAR,
} from "../../../shared/reporting/period";
import {
  loadPeriodBaseDataUncached,
  loadPeriodBaseDataSnapshots,
} from "../base-data/period-base-data-loader.server";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import {
  BOOK_CACHE_TTL_SECONDS,
  getBookCacheNamespace,
  tryReadBookRevision,
} from "../../book-cache/context.server";
import {
  getPeriodInflightCacheKey,
  resolveMultiYearCache,
  resolvePeriodCachePeriodKey,
} from "./period-cache.server";

const PERIOD_BASE_CACHE_MAX_SERIALIZED_BYTES = 2 * 1024 * 1024;

const reportPeriodBaseCacheReadFailure = createCacheFailureReporter(
  "Failed to read period base-data cache entry; continuing uncached.",
);
const reportPeriodBaseCacheWriteFailure = createCacheFailureReporter(
  "Failed to write period base-data cache entry; continuing uncached.",
);

const runSharedLoad = createUserScopedSharedWork<PeriodBaseData[]>();

export async function getOrLoadPeriodBaseData(args: {
  accountBookId: string;
  period?: unknown;
  now?: Date;
  includeFlow?: boolean;
}): Promise<PeriodBaseData> {
  const periodValue = normalizePeriodValue(args.period);
  const now = args.now ?? new Date();
  const loadUncached = () =>
    loadPeriodBaseDataUncached({
      includeFlow: args.includeFlow,
      accountBookId: args.accountBookId,
      period: periodValue,
      now,
    });
  const redis = await getRedisClient();
  if (!redis) {
    return loadUncached();
  }

  const cacheEnv = getBookCacheNamespace();
  // Read the committed database revision before joining an inflight load. A
  // process that missed Redis cleanup must never join a pre-mutation promise.
  const generation = await tryReadBookRevision({
    accountBookId: args.accountBookId,
  });
  if (generation === null) {
    return loadUncached();
  }
  const span = parseMultiYearRequest(periodValue)
    ? await resolveMultiYearCache({
        accountBookId: args.accountBookId,
        periodValue,
        now,
      })
    : undefined;
  const [data] = await loadCachedPeriods({
    now,
    span,
    accountBookId: args.accountBookId,
    periods: [periodValue],
    periodKeys: [span?.key ?? getPeriodInflightCacheKey(periodValue, now)],
    includeFlow: args.includeFlow,
    redis,
    cacheEnv,
    generation,
  });
  return data;
}

type CacheContext = {
  now: Date;
  span?: Awaited<ReturnType<typeof resolveMultiYearCache>>;
  includeFlow?: boolean;
  accountBookId: string;
  cacheEnv: string;
  generation: string;
  redis: NonNullable<Awaited<ReturnType<typeof getRedisClient>>>;
};

async function readEntry(
  {
    accountBookId,
    cacheEnv,
    generation,
    redis,
    includeFlow,
    now,
    span,
  }: CacheContext,
  periodValue: string,
) {
  const periodCacheKey =
    span?.key ??
    (await resolvePeriodCachePeriodKey({
      now,
      accountBookId,
      periodValue,
    }));
  const needsCounts =
    span ||
    parseRollingPeriod(periodValue) ||
    parseExplicitYearPeriod(periodValue) ||
    periodValue === PERIOD_PRESET_YTD ||
    periodValue === PERIOD_PRESET_LAST_YEAR;
  const entryKey = getPeriodBaseCacheEntryKey({
    cacheEnv,
    accountBookId,
    generation,
    // Require posting counts and the owner of each posted clearing leg.
    periodCacheKey: includeFlow
      ? periodCacheKey + (needsCounts ? ":report:3" : ":report")
      : periodCacheKey,
  });

  const cached = await timeHistoryOperation("baseCacheRead", () =>
    readValidatedMoneyCache({
      read: () => redis.get(entryKey),
      maxBytes: PERIOD_BASE_CACHE_MAX_SERIALIZED_BYTES,
      validate: (value: unknown): value is PeriodBaseData =>
        isPeriodBaseDataCacheEntry(value) &&
        value.accountBookId === accountBookId &&
        (!includeFlow || value.flowOpening?.revision === generation) &&
        value.periodValue === periodValue &&
        (span
          ? span.matches(value.selection)
          : !value.selection.multiYear &&
            value.selection.granularity !== "multi-year"),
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
      await redis.setEx(entryKey, BOOK_CACHE_TTL_SECONDS, serialized);
      checkResourceBudget();
      await redis.sAdd(indexKey, entryKey);
      checkResourceBudget();
      await redis.expire(indexKey, BOOK_CACHE_TTL_SECONDS);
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
  const now = new Date();
  const periodKeys = args.periods.map((value) =>
    getPeriodInflightCacheKey(value, now),
  );
  const redis = await getRedisClient();
  if (!redis) {
    const snapshots = await loadPeriodBaseDataSnapshots({
      ...args,
      now,
      expectedRevision: args.generation,
    });
    return snapshots.map((snapshot) => snapshot.data);
  }
  try {
    return await loadCachedPeriods({
      ...args,
      now,
      periodKeys,
      redis,
      cacheEnv: getBookCacheNamespace(),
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
        now: args.now,
        expectedRevision: args.expectedRevision,
        includeFlow: args.includeFlow,
      });
      await Promise.all(
        snapshots.map(async ({ revision, data }, offset) => {
          if (
            revision === generation &&
            (!args.span || args.span.matches(data.selection))
          )
            await writeEntry(args, entries[i + offset].entryKey, data);
        }),
      );
      results.push(...snapshots.map((snapshot) => snapshot.data));
      i = end;
    }
    return results;
  });
}
