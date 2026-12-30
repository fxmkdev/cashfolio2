import { archiveSeriesKey } from "./keys";
import { priceWork } from "./history/scope.server";
import type { HistorySeries } from "./history/types";
import {
  checkResourceBudget,
  createUserScopedSharedWork,
  reuseResourceRequestWork,
} from "../resource-context.server";
import { rethrowResourceError } from "../resource-error";
import {
  BACKTRACKED_FALLBACK_TTL_SECONDS,
  BACKTRACKED_NO_DATA_FALLBACK_TTL_SECONDS,
  MAX_BACKTRACK_DAYS,
  VALUATION_SERIES_RETENTION_MS,
  MISSED_ATTEMPT_COOLDOWN_TTL_SECONDS,
} from "./constants";
import { subUtcDay, toSeriesTimestamp, toUtcDay } from "./date-utils";
import {
  clearBacktrackedFallbackFromCache,
  clearMissedAttemptForSeriesTimestamp,
  getBacktrackedFallbackFromCache,
  getCachedRate,
  getRecentMissForSeriesTimestamp,
  storeBacktrackedFallbackInCache,
  storeCachedRate,
  storeMissedAttemptForSeriesTimestamp,
} from "./cache.server";
import {
  VALUATION_PROVIDER_REQUEST_REASONS,
  type ValuationProviderRequestReason,
} from "./provider-usage.server";
import type {
  BacktrackedFallbackCacheEntry,
  CachedRateResult,
  FetchRateResult,
  ValuationRateLookupResult,
} from "./types";
import { NO_DATA_FETCH_RESULT } from "./types";

export type RateWithBacktrackingInput = {
  series?: Omit<HistorySeries, "key">;
  seriesKey: string;
  backtrackedFallbackCacheKey: string;
  date: Date;
  latestFetchableDate?: Date;
  fetchRate: (
    date: Date,
    requestReason: ValuationProviderRequestReason,
  ) => Promise<FetchRateResult>;
  stopOnExplicitNoData?: boolean;
};

type RateWithBacktrackingDeps = {
  maxBacktrackDays: number;
  backtrackedFallbackTtlSeconds: number;
  backtrackedNoDataFallbackTtlSeconds: number;
  missedAttemptCooldownTtlSeconds: number;
  toSeriesTimestamp: (date: Date) => number;
  toUtcDay: (date: Date) => Date;
  subUtcDay: (date: Date) => Date;
  getCachedRate: (
    key: string,
    timestamp: number,
  ) => Promise<CachedRateResult | null>;
  storeCachedRate: (
    key: string,
    timestamp: number,
    rate: number,
  ) => Promise<void>;
  getBacktrackedFallbackFromCache: (
    key: string,
  ) => Promise<BacktrackedFallbackCacheEntry | null>;
  storeBacktrackedFallbackInCache: (
    key: string,
    entry: BacktrackedFallbackCacheEntry,
    ttlSeconds: number,
  ) => Promise<void>;
  clearBacktrackedFallbackFromCache: (key: string) => Promise<void>;
  getRecentMissForSeriesTimestamp: typeof getRecentMissForSeriesTimestamp;
  storeMissedAttemptForSeriesTimestamp: typeof storeMissedAttemptForSeriesTimestamp;
  clearMissedAttemptForSeriesTimestamp: (
    seriesKey: string,
    timestamp: number,
  ) => Promise<void>;
};

const defaultDeps: RateWithBacktrackingDeps = {
  maxBacktrackDays: MAX_BACKTRACK_DAYS,
  backtrackedFallbackTtlSeconds: BACKTRACKED_FALLBACK_TTL_SECONDS,
  backtrackedNoDataFallbackTtlSeconds: BACKTRACKED_NO_DATA_FALLBACK_TTL_SECONDS,
  missedAttemptCooldownTtlSeconds: MISSED_ATTEMPT_COOLDOWN_TTL_SECONDS,
  toSeriesTimestamp,
  toUtcDay,
  subUtcDay,
  getCachedRate,
  storeCachedRate,
  getBacktrackedFallbackFromCache,
  storeBacktrackedFallbackInCache,
  clearBacktrackedFallbackFromCache,
  getRecentMissForSeriesTimestamp,
  storeMissedAttemptForSeriesTimestamp,
  clearMissedAttemptForSeriesTimestamp,
};

const runProviderFetch = createUserScopedSharedWork<FetchRateResult>();

function getInFlightProviderFetchKey(
  seriesKey: string,
  timestamp: number,
): string {
  return `${seriesKey}:${timestamp}`;
}

async function fetchRateWithInFlightDedup(args: {
  seriesKey: string;
  timestamp: number;
  date: Date;
  requestReason: ValuationProviderRequestReason;
  fetchRate: (
    date: Date,
    requestReason: ValuationProviderRequestReason,
  ) => Promise<FetchRateResult>;
}): Promise<FetchRateResult> {
  const inFlightKey = getInFlightProviderFetchKey(
    args.seriesKey,
    args.timestamp,
  );
  return runProviderFetch(
    priceWork.getStore() ? `report:${inFlightKey}` : inFlightKey,
    () => args.fetchRate(args.date, args.requestReason),
  );
}

export async function getRateWithBacktracking(
  args: RateWithBacktrackingInput,
  deps: RateWithBacktrackingDeps = defaultDeps,
): Promise<number | null> {
  const result = await getRateWithBacktrackingDetails(args, deps);
  return result.rate;
}

export async function getRateWithBacktrackingDetails(
  args: RateWithBacktrackingInput,
  deps: RateWithBacktrackingDeps = defaultDeps,
): Promise<ValuationRateLookupResult> {
  const work = priceWork.getStore();
  const requestedTimestamp = deps.toSeriesTimestamp(args.date);
  const latestFetchableTimestamp = work
    ? Math.min(requestedTimestamp, Date.parse(work.publication))
    : args.latestFetchableDate
      ? Math.min(
          requestedTimestamp,
          deps.toSeriesTimestamp(args.latestFetchableDate),
        )
      : requestedTimestamp;
  const key = args.seriesKey;
  // A pre-publication fallback must not mask a newly fetchable close.
  const backtrackedFallbackCacheKey = work
    ? `${args.backtrackedFallbackCacheKey}:report:${latestFetchableTimestamp}`
    : args.series && latestFetchableTimestamp < requestedTimestamp
      ? `${args.backtrackedFallbackCacheKey}:as-of:${latestFetchableTimestamp}`
      : args.backtrackedFallbackCacheKey;
  const stopOnExplicitNoData = args.stopOnExplicitNoData ?? true;

  // RedisTimeSeries measures retention from the newest sample, which can
  // evict even the opening of ten complete calendar years (including leap days).
  const floor =
    work && Date.parse(work.publication) - VALUATION_SERIES_RETENTION_MS;
  const through = work ? latestFetchableTimestamp : requestedTimestamp;
  let cached = await deps.getCachedRate(key, through);
  // Even recent requests can depend on an archived predecessor. A main
  // sample at or above the floor is newer than every archived sample.
  if (
    floor !== undefined &&
    (!cached || cached.timestamp < Math.min(floor, through))
  ) {
    const older = await deps.getCachedRate(archiveSeriesKey(key), through);
    if (older && (!cached || older.timestamp > cached.timestamp))
      cached = older;
  }
  if (cached?.timestamp === requestedTimestamp) {
    await deps.clearBacktrackedFallbackFromCache(backtrackedFallbackCacheKey);
    return { rate: cached.rate, source: "timeSeries" };
  }
  if (cached && latestFetchableTimestamp <= cached.timestamp) {
    await deps.clearBacktrackedFallbackFromCache(backtrackedFallbackCacheKey);
    return { rate: cached.rate, source: "timeSeries" };
  }

  const cachedBacktrackedFallback = await deps.getBacktrackedFallbackFromCache(
    backtrackedFallbackCacheKey,
  );
  if (cachedBacktrackedFallback) {
    if (cachedBacktrackedFallback.kind === "noData") {
      if (stopOnExplicitNoData) {
        return { rate: null, source: "missing" };
      }
      await deps.clearBacktrackedFallbackFromCache(backtrackedFallbackCacheKey);
    } else {
      // Another reader may have confirmed explicit no-data while this
      // temporary rate was live. An exact stored quote still wins above.
      if (
        stopOnExplicitNoData &&
        (await deps.getRecentMissForSeriesTimestamp(
          key,
          latestFetchableTimestamp,
        )) === "noData"
      ) {
        return { rate: null, source: "missing" };
      }
      return { rate: cachedBacktrackedFallback.rate, source: "fallback" };
    }
  }

  let requestedDate =
    latestFetchableTimestamp < requestedTimestamp
      ? new Date(latestFetchableTimestamp)
      : deps.toUtcDay(args.date);
  let hasAttemptedProviderFetch = false;
  for (let i = 0; i <= deps.maxBacktrackDays; i++) {
    checkResourceBudget();
    const currentTimestamp = deps.toSeriesTimestamp(requestedDate);
    if (cached && currentTimestamp <= cached.timestamp) {
      await deps.storeBacktrackedFallbackInCache(
        backtrackedFallbackCacheKey,
        {
          kind: "rate",
          rate: cached.rate,
          sourceTimestamp: cached.timestamp,
        },
        deps.backtrackedFallbackTtlSeconds,
      );
      // An older stored quote is temporary until newer fetchable days are available.
      return { rate: cached.rate, source: "fallback" };
    }

    const miss = await deps.getRecentMissForSeriesTimestamp(
      key,
      currentTimestamp,
    );
    if (miss === "noData" && stopOnExplicitNoData)
      return { rate: null, source: "missing" };
    if (miss) {
      requestedDate = deps.subUtcDay(requestedDate);
      continue;
    }

    const requestReason = hasAttemptedProviderFetch
      ? VALUATION_PROVIDER_REQUEST_REASONS.BACKTRACK_PROBE
      : VALUATION_PROVIDER_REQUEST_REASONS.INITIAL_PROBE;
    hasAttemptedProviderFetch = true;
    const single = () =>
      fetchRateWithInFlightDedup({
        seriesKey: key,
        timestamp: currentTimestamp,
        date: requestedDate,
        requestReason,
        fetchRate: args.fetchRate,
      });
    const series = args.series;
    const fetchedRate = await reuseResourceRequestWork(
      `provider:${getInFlightProviderFetchKey(key, currentTimestamp)}`,
      () =>
        work && series
          ? work.probe({
              series: { ...series, key },
              date: requestedDate,
              single,
            })
          : single(),
    );
    if (fetchedRate === NO_DATA_FETCH_RESULT) {
      await deps.storeMissedAttemptForSeriesTimestamp({
        kind: "noData",
        seriesKey: key,
        timestamp: currentTimestamp,
        ttlSeconds: deps.missedAttemptCooldownTtlSeconds,
      });
      if (stopOnExplicitNoData) {
        await deps.storeBacktrackedFallbackInCache(
          backtrackedFallbackCacheKey,
          { kind: "noData" },
          deps.backtrackedNoDataFallbackTtlSeconds,
        );
        return { rate: null, source: "missing" };
      }
      requestedDate = deps.subUtcDay(requestedDate);
      continue;
    }

    if (typeof fetchedRate === "number") {
      try {
        await deps.storeCachedRate(
          floor !== undefined && currentTimestamp < floor
            ? archiveSeriesKey(key)
            : key,
          currentTimestamp,
          fetchedRate,
        );
      } catch (error) {
        rethrowResourceError(error);
        console.error(
          "Failed to cache valuation rate",
          { key, requestedDate: requestedDate.toISOString() },
          error,
        );
      }

      if (currentTimestamp < requestedTimestamp) {
        await deps.storeBacktrackedFallbackInCache(
          backtrackedFallbackCacheKey,
          {
            kind: "rate",
            rate: fetchedRate,
            sourceTimestamp: currentTimestamp,
          },
          deps.backtrackedFallbackTtlSeconds,
        );
      } else {
        await deps.clearBacktrackedFallbackFromCache(
          backtrackedFallbackCacheKey,
        );
      }

      await deps.clearMissedAttemptForSeriesTimestamp(key, currentTimestamp);

      return { rate: fetchedRate, source: "provider" };
    }

    await deps.storeMissedAttemptForSeriesTimestamp({
      kind: "unavailable",
      seriesKey: key,
      timestamp: currentTimestamp,
      ttlSeconds: deps.missedAttemptCooldownTtlSeconds,
    });

    requestedDate = deps.subUtcDay(requestedDate);
  }

  if (cached) {
    await deps.storeBacktrackedFallbackInCache(
      backtrackedFallbackCacheKey,
      {
        kind: "rate",
        rate: cached.rate,
        sourceTimestamp: cached.timestamp,
      },
      deps.backtrackedFallbackTtlSeconds,
    );
    return { rate: cached.rate, source: "fallback" };
  }

  return { rate: null, source: "missing" };
}
