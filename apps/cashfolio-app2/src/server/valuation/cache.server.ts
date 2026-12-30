import { checkResourceBudget } from "../resource-context.server";
import { rethrowResourceError } from "../resource-error";
import { getRedisClient } from "../../redis.server";
import {
  ARCHIVE_TTL_SECONDS,
  VALUATION_SERIES_RETENTION_MS,
} from "./constants";
import { ARCHIVE_PREFIX, getMissedAttemptCooldownCacheKey } from "./keys";
import type {
  BacktrackedFallbackCacheEntry,
  CachedRateResult,
  ValuationMiss,
} from "./types";

let hasWarnedValuationCacheReadFailure = false;
let hasWarnedValuationFallbackCacheReadFailure = false;
let hasWarnedValuationFallbackCacheWriteFailure = false;
let hasWarnedValuationMissCooldownCacheReadFailure = false;
let hasWarnedValuationMissCooldownCacheStoreFailure = false;
let hasWarnedValuationMissCooldownCacheClearFailure = false;

export async function getCachedRate(
  key: string,
  timestamp: number,
): Promise<CachedRateResult | null> {
  try {
    const redis = await getRedisClient();
    if (!redis || !(await redis.exists(key))) return null;

    if (key.startsWith(ARCHIVE_PREFIX)) {
      // Check the lifetime of the same snapshot as the exact or preceding quote.
      const [ttl, [entry]] = await redis
        .multi()
        .pTTL(key)
        .ts.revRange(key, "-", timestamp, { COUNT: 1 })
        .execTyped();
      if (ttl === -1) {
        checkResourceBudget();
        // Only remove a still-persistent series, even after a delayed reply.
        await redis.expire(key, 0, "NX");
      }
      if (!entry || ttl <= 0 || ttl > ARCHIVE_TTL_SECONDS * 1000) return null;
      return { rate: entry.value, timestamp: entry.timestamp };
    }

    const [exactEntry] = await redis.ts.range(key, timestamp, timestamp, {
      COUNT: 1,
    });
    if (exactEntry) {
      return { rate: exactEntry.value, timestamp: exactEntry.timestamp };
    }

    const [latestEntry] = await redis.ts.revRange(key, "-", timestamp, {
      COUNT: 1,
    });
    if (!latestEntry) return null;

    return { rate: latestEntry.value, timestamp: latestEntry.timestamp };
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationCacheReadFailure) {
      console.warn(
        "Failed to read valuation rate from Redis cache; continuing with API lookup.",
        error,
      );
      hasWarnedValuationCacheReadFailure = true;
    }
    return null;
  }
}

export async function storeCachedRate(
  key: string,
  timestamp: number,
  rate: number,
): Promise<void> {
  const redis = await getRedisClient();
  if (!redis) return;

  checkResourceBudget();
  if (key.startsWith(ARCHIVE_PREFIX)) {
    // Drop any orphan before adding a sample. Both NX guards leave an
    // existing deadline intact, so later quotes cannot extend the archive.
    await redis
      .multi()
      .expire(key, 0, "NX")
      .ts.add(key, timestamp, rate, { ON_DUPLICATE: "LAST", RETENTION: 0 })
      .expire(key, ARCHIVE_TTL_SECONDS, "NX")
      .exec();
    return;
  }
  await redis.ts.add(key, timestamp, rate, {
    ON_DUPLICATE: "LAST",
    RETENTION: VALUATION_SERIES_RETENTION_MS,
  });
}

export async function getBacktrackedFallbackFromCache(
  key: string,
): Promise<BacktrackedFallbackCacheEntry | null> {
  try {
    const redis = await getRedisClient();
    if (!redis) return null;

    const rawValue = await redis.get(key);
    if (!rawValue) return null;

    const parsed = JSON.parse(rawValue) as {
      kind?: unknown;
      rate?: unknown;
      sourceTimestamp?: unknown;
    };
    if (parsed.kind === "noData") {
      return { kind: "noData" };
    }

    if (
      parsed.kind === "rate" &&
      typeof parsed.rate === "number" &&
      typeof parsed.sourceTimestamp === "number"
    ) {
      return {
        kind: "rate",
        rate: parsed.rate,
        sourceTimestamp: parsed.sourceTimestamp,
      };
    }

    // Backward compatibility for previously stored entries without a `kind`.
    if (
      typeof parsed.rate === "number" &&
      typeof parsed.sourceTimestamp === "number"
    ) {
      return {
        kind: "rate",
        rate: parsed.rate,
        sourceTimestamp: parsed.sourceTimestamp,
      };
    }

    return null;
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationFallbackCacheReadFailure) {
      console.warn(
        "Failed to read backtracked valuation fallback from Redis cache; continuing without fallback cache.",
        error,
      );
      hasWarnedValuationFallbackCacheReadFailure = true;
    }
    return null;
  }
}

export async function storeBacktrackedFallbackInCache(
  key: string,
  entry: BacktrackedFallbackCacheEntry,
  ttlSeconds: number,
): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis) return;

    checkResourceBudget();
    await redis.setEx(key, ttlSeconds, JSON.stringify(entry));
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationFallbackCacheWriteFailure) {
      console.warn(
        "Failed to store backtracked valuation fallback in Redis cache.",
        error,
      );
      hasWarnedValuationFallbackCacheWriteFailure = true;
    }
  }
}

export async function clearBacktrackedFallbackFromCache(
  key: string,
): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis) return;
    checkResourceBudget();
    await redis.del(key);
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationFallbackCacheWriteFailure) {
      console.warn(
        "Failed to clear backtracked valuation fallback from Redis cache.",
        error,
      );
      hasWarnedValuationFallbackCacheWriteFailure = true;
    }
  }
}

export async function getRecentMissForSeriesTimestamp(
  seriesKey: string,
  timestamp: number,
): Promise<ValuationMiss | null> {
  try {
    const redis = await getRedisClient();
    if (!redis) return null;

    const value = await redis.get(
      getMissedAttemptCooldownCacheKey(seriesKey, timestamp),
    );
    return value === "noData" || value === "unavailable" ? value : null;
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationMissCooldownCacheReadFailure) {
      console.warn(
        "Failed to read valuation miss-attempt cooldown from Redis cache; continuing without cooldown cache.",
        error,
      );
      hasWarnedValuationMissCooldownCacheReadFailure = true;
    }
    return null;
  }
}

export async function storeMissedAttemptForSeriesTimestamp(args: {
  kind: ValuationMiss;
  seriesKey: string;
  timestamp: number;
  ttlSeconds: number;
}): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis) return;

    const missKey = getMissedAttemptCooldownCacheKey(
      args.seriesKey,
      args.timestamp,
    );
    checkResourceBudget();
    // A concurrent unusable response cannot downgrade explicit no-data.
    if (args.kind === "noData")
      await redis.setEx(missKey, args.ttlSeconds, args.kind);
    else await redis.set(missKey, args.kind, { EX: args.ttlSeconds, NX: true });
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationMissCooldownCacheStoreFailure) {
      console.warn(
        "Failed to store valuation miss-attempt cooldown in Redis cache.",
        error,
      );
      hasWarnedValuationMissCooldownCacheStoreFailure = true;
    }
  }
}

export async function clearMissedAttemptForSeriesTimestamp(
  seriesKey: string,
  timestamp: number,
): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis) return;

    const missKey = getMissedAttemptCooldownCacheKey(seriesKey, timestamp);
    checkResourceBudget();
    await redis.del(missKey);
  } catch (error) {
    rethrowResourceError(error);
    if (!hasWarnedValuationMissCooldownCacheClearFailure) {
      console.warn(
        "Failed to clear valuation miss-attempt cooldown in Redis cache.",
        error,
      );
      hasWarnedValuationMissCooldownCacheClearFailure = true;
    }
  }
}
