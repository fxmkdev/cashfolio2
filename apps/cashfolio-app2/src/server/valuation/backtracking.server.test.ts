import { describe, expect, test, vi } from "vitest";
import {
  getRateWithBacktracking,
  getRateWithBacktrackingDetails,
} from "./backtracking.server";
import { NO_DATA_FETCH_RESULT } from "./types";
import { withResourceRequest } from "../resource-context.server";

function createDeps() {
  return {
    maxBacktrackDays: 3,
    backtrackedFallbackTtlSeconds: 3600,
    backtrackedNoDataFallbackTtlSeconds: 3600,
    missedAttemptCooldownTtlSeconds: 3600,
    toSeriesTimestamp: (date: Date) =>
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
    toUtcDay: (date: Date) =>
      new Date(
        Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
      ),
    subUtcDay: (date: Date) => new Date(date.getTime() - 24 * 60 * 60 * 1000),
    getCachedRate: vi.fn().mockResolvedValue(null),
    storeCachedRate: vi.fn().mockResolvedValue(undefined),
    getBacktrackedFallbackFromCache: vi.fn().mockResolvedValue(null),
    storeBacktrackedFallbackInCache: vi.fn().mockResolvedValue(undefined),
    clearBacktrackedFallbackFromCache: vi.fn().mockResolvedValue(undefined),
    getRecentMissForSeriesTimestamp: vi.fn().mockResolvedValue(null),
    storeMissedAttemptForSeriesTimestamp: vi.fn().mockResolvedValue(undefined),
    clearMissedAttemptForSeriesTimestamp: vi.fn().mockResolvedValue(undefined),
  };
}

describe("getRateWithBacktracking", () => {
  test("reuses settled probes within a request without an external cache, but not across requests", async () => {
    const deps = createDeps();
    const fetchRate = vi.fn().mockResolvedValue(1.23);
    const lookup = () =>
      getRateWithBacktracking(
        {
          seriesKey: "request-memo",
          backtrackedFallbackCacheKey: "request-memo-fallback",
          date: new Date("2026-03-28Z"),
          fetchRate,
        },
        deps,
      );
    for (let request = 0; request < 2; request++) {
      await withResourceRequest(new AbortController().signal, async () => {
        expect(await lookup()).toBe(1.23);
        expect(await lookup()).toBe(1.23);
        return new Response();
      });
      expect(fetchRate).toHaveBeenCalledTimes(request + 1);
    }
  });
  test("returns exact cached hit and clears stale fallback cache", async () => {
    const deps = createDeps();
    const requestedDate = new Date("2026-03-28T10:00:00.000Z");
    const requestedTimestamp = deps.toSeriesTimestamp(requestedDate);

    deps.getCachedRate.mockResolvedValueOnce({
      rate: 1.234,
      timestamp: requestedTimestamp,
    });

    const fetchRate = vi.fn().mockResolvedValue(999);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(1.234);
    expect(fetchRate).not.toHaveBeenCalled();
    expect(deps.clearBacktrackedFallbackFromCache).toHaveBeenCalledWith(
      "valuation:fallback:key",
    );
  });

  test("detailed lookup marks exact cached hit as TimeSeries source", async () => {
    const deps = createDeps();
    const requestedDate = new Date("2026-03-28T10:00:00.000Z");
    const requestedTimestamp = deps.toSeriesTimestamp(requestedDate);
    deps.getCachedRate.mockResolvedValueOnce({
      rate: 1.234,
      timestamp: requestedTimestamp,
    });

    const result = await getRateWithBacktrackingDetails(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        fetchRate: vi.fn(),
      },
      deps,
    );

    expect(result).toEqual({ rate: 1.234, source: "timeSeries" });
  });

  test("detailed lookup treats a quote covering the publication cutoff as stable", async () => {
    const deps = createDeps();
    const latestFetchableDate = new Date("2026-05-11Z");
    deps.getCachedRate.mockResolvedValueOnce({
      rate: 120,
      timestamp: latestFetchableDate.getTime(),
    });
    const fetchRate = vi.fn();
    expect(
      await getRateWithBacktrackingDetails(
        {
          seriesKey: "valuation:key",
          backtrackedFallbackCacheKey: "valuation:fallback:key",
          date: new Date("2026-05-12Z"),
          latestFetchableDate,
          fetchRate,
        },
        deps,
      ),
    ).toEqual({ rate: 120, source: "timeSeries" });
    expect(fetchRate).not.toHaveBeenCalled();
    expect(deps.clearBacktrackedFallbackFromCache).toHaveBeenCalledWith(
      "valuation:fallback:key",
    );
  });

  test.each(["failed probes", "cooldown skips", "explicit no data"])(
    "marks an older TimeSeries quote reached through %s as temporary fallback",
    async (kind) => {
      const deps = createDeps();
      deps.getCachedRate.mockResolvedValueOnce({
        rate: 110,
        timestamp: Date.UTC(2026, 4, 8),
      });
      deps.getRecentMissForSeriesTimestamp.mockResolvedValue(
        kind === "cooldown skips" ? "unavailable" : null,
      );
      const fetchRate = vi
        .fn()
        .mockResolvedValue(
          kind === "explicit no data" ? NO_DATA_FETCH_RESULT : null,
        );
      const result = await getRateWithBacktrackingDetails(
        {
          seriesKey: "valuation:key",
          backtrackedFallbackCacheKey: "valuation:fallback:key",
          date: new Date("2026-05-12Z"),
          latestFetchableDate: new Date("2026-05-11Z"),
          stopOnExplicitNoData: false,
          fetchRate,
        },
        deps,
      );
      expect(result).toEqual({ rate: 110, source: "fallback" });
      expect(fetchRate).toHaveBeenCalledTimes(
        kind === "cooldown skips" ? 0 : 3,
      );
      expect(deps.storeBacktrackedFallbackInCache).toHaveBeenCalledWith(
        "valuation:fallback:key",
        { kind: "rate", rate: 110, sourceTimestamp: Date.UTC(2026, 4, 8) },
        3600,
      );
    },
  );

  test("marks an older TimeSeries quote beyond the search window as temporary fallback", async () => {
    const deps = createDeps();
    deps.getCachedRate.mockResolvedValueOnce({
      rate: 100,
      timestamp: Date.UTC(2026, 3, 30),
    });
    const fetchRate = vi.fn().mockResolvedValue(null);
    expect(
      await getRateWithBacktrackingDetails(
        {
          seriesKey: "valuation:key",
          backtrackedFallbackCacheKey: "valuation:fallback:key",
          date: new Date("2026-05-12Z"),
          latestFetchableDate: new Date("2026-05-11Z"),
          fetchRate,
        },
        deps,
      ),
    ).toEqual({ rate: 100, source: "fallback" });
    expect(fetchRate).toHaveBeenCalledTimes(4);
    expect(deps.storeBacktrackedFallbackInCache).toHaveBeenCalledWith(
      "valuation:fallback:key",
      { kind: "rate", rate: 100, sourceTimestamp: Date.UTC(2026, 3, 30) },
      3600,
    );
  });

  test("detailed lookup marks fallback hits as fallback source", async () => {
    const deps = createDeps();
    deps.getBacktrackedFallbackFromCache.mockResolvedValueOnce({
      kind: "rate",
      rate: 0.88,
      sourceTimestamp: Date.UTC(2026, 2, 27),
    });

    const result = await getRateWithBacktrackingDetails(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: new Date("2026-03-28T00:00:00.000Z"),
        fetchRate: vi.fn(),
      },
      deps,
    );

    expect(result).toEqual({ rate: 0.88, source: "fallback" });
  });

  test("reuses cached backtracked fallback rate without provider call", async () => {
    const deps = createDeps();
    deps.getBacktrackedFallbackFromCache.mockResolvedValueOnce({
      kind: "rate",
      rate: 0.88,
      sourceTimestamp: Date.UTC(2026, 2, 27),
    });

    const fetchRate = vi.fn().mockResolvedValue(999);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: new Date("2026-03-28T00:00:00.000Z"),
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(0.88);
    expect(fetchRate).not.toHaveBeenCalled();
  });

  test("stores backtracked fallback after fetch and reuses it on next request", async () => {
    const deps = createDeps();
    const fallbackCache = new Map<
      string,
      { kind: "rate"; rate: number; sourceTimestamp: number }
    >();

    deps.getBacktrackedFallbackFromCache.mockImplementation(async (key) => {
      return fallbackCache.get(key) ?? null;
    });
    deps.storeBacktrackedFallbackInCache.mockImplementation(
      async (key, entry) => {
        if (entry.kind === "rate") {
          fallbackCache.set(key, entry);
        }
      },
    );

    const requestedDate = new Date("2026-03-28T00:00:00.000Z");
    const fetchRate = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0.91);

    const firstResult = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        fetchRate,
      },
      deps,
    );

    expect(firstResult).toBe(0.91);
    expect(fetchRate).toHaveBeenCalledTimes(2);

    const secondFetchRate = vi.fn().mockResolvedValue(999);
    const secondResult = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        fetchRate: secondFetchRate,
      },
      deps,
    );

    expect(secondResult).toBe(0.91);
    expect(secondFetchRate).not.toHaveBeenCalled();
  });

  test("stores explicit no-data fallback and returns null", async () => {
    const deps = createDeps();
    const fetchRate = vi.fn().mockResolvedValue(NO_DATA_FETCH_RESULT);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: new Date("2026-03-28T00:00:00.000Z"),
        fetchRate,
      },
      deps,
    );

    expect(result).toBeNull();
    expect(deps.storeBacktrackedFallbackInCache).toHaveBeenCalledWith(
      "valuation:fallback:key",
      { kind: "noData" },
      3600,
    );
    expect(deps.storeMissedAttemptForSeriesTimestamp).toHaveBeenCalledWith({
      kind: "noData",
      seriesKey: "valuation:key",
      timestamp: Date.UTC(2026, 2, 28),
      ttlSeconds: 3600,
    });
  });

  test("skips provider call for days with active miss-attempt cooldown", async () => {
    const deps = createDeps();
    deps.getRecentMissForSeriesTimestamp.mockResolvedValueOnce("unavailable");
    const fetchRate = vi.fn().mockResolvedValue(0.91);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: new Date("2026-03-28T00:00:00.000Z"),
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(0.91);
    expect(fetchRate).toHaveBeenCalledTimes(1);
    expect(fetchRate).toHaveBeenCalledWith(
      new Date("2026-03-27T00:00:00.000Z"),
      "INITIAL_PROBE",
    );
  });

  test("stores miss-attempt cooldown for null provider result", async () => {
    const deps = createDeps();
    const fetchRate = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0.91);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: new Date("2026-03-28T00:00:00.000Z"),
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(0.91);
    expect(deps.storeMissedAttemptForSeriesTimestamp).toHaveBeenCalledWith({
      kind: "unavailable",
      seriesKey: "valuation:key",
      timestamp: Date.UTC(2026, 2, 28),
      ttlSeconds: 3600,
    });
  });

  test("clears miss-attempt cooldown for fetched numeric rate", async () => {
    const deps = createDeps();
    const requestedDate = new Date("2026-03-28T00:00:00.000Z");
    const fetchRate = vi.fn().mockResolvedValue(0.91);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(0.91);
    expect(deps.clearMissedAttemptForSeriesTimestamp).toHaveBeenCalledWith(
      "valuation:key",
      Date.UTC(2026, 2, 28),
    );
  });

  test("returns cached backtracked rate without provider call when requested day is not fetchable yet", async () => {
    const deps = createDeps();
    const requestedDate = new Date("2026-03-28T10:00:00.000Z");
    const latestFetchableDate = new Date("2026-03-27T00:00:00.000Z");
    deps.getCachedRate.mockResolvedValueOnce({
      rate: 1.5,
      timestamp: deps.toSeriesTimestamp(latestFetchableDate),
    });
    const fetchRate = vi.fn().mockResolvedValue(999);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        latestFetchableDate,
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(1.5);
    expect(fetchRate).not.toHaveBeenCalled();
    expect(deps.clearBacktrackedFallbackFromCache).toHaveBeenCalledWith(
      "valuation:fallback:key",
    );
  });

  test("starts backtracking from latest fetchable date when requested day is not yet published", async () => {
    const deps = createDeps();
    const requestedDate = new Date("2026-03-28T10:00:00.000Z");
    const latestFetchableDate = new Date("2026-03-27T00:00:00.000Z");
    const fetchRate = vi.fn().mockResolvedValue(0.91);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: requestedDate,
        latestFetchableDate,
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(0.91);
    expect(fetchRate).toHaveBeenCalledTimes(1);
    expect(fetchRate).toHaveBeenCalledWith(
      latestFetchableDate,
      "INITIAL_PROBE",
    );
  });

  test("passes initial and backtrack request reasons to provider fetches", async () => {
    const deps = createDeps();
    const fetchRate = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(0.91);

    const result = await getRateWithBacktracking(
      {
        seriesKey: "valuation:key",
        backtrackedFallbackCacheKey: "valuation:fallback:key",
        date: new Date("2026-03-28T00:00:00.000Z"),
        fetchRate,
      },
      deps,
    );

    expect(result).toBe(0.91);
    expect(fetchRate).toHaveBeenNthCalledWith(
      1,
      new Date("2026-03-28T00:00:00.000Z"),
      "INITIAL_PROBE",
    );
    expect(fetchRate).toHaveBeenNthCalledWith(
      2,
      new Date("2026-03-27T00:00:00.000Z"),
      "BACKTRACK_PROBE",
    );
  });

  test("deduplicates in-flight provider fetches for the same series/date", async () => {
    const deps = createDeps();
    const requestedDate = new Date("2026-03-28T10:00:00.000Z");
    const fetchRate = vi
      .fn()
      .mockImplementation(
        async () =>
          await new Promise<number>((resolve) =>
            setTimeout(() => resolve(1.23), 10),
          ),
      );

    const [firstResult, secondResult] = await Promise.all([
      getRateWithBacktracking(
        {
          seriesKey: "valuation:key",
          backtrackedFallbackCacheKey: "valuation:fallback:key-1",
          date: requestedDate,
          fetchRate,
        },
        deps,
      ),
      getRateWithBacktracking(
        {
          seriesKey: "valuation:key",
          backtrackedFallbackCacheKey: "valuation:fallback:key-2",
          date: requestedDate,
          fetchRate,
        },
        deps,
      ),
    ]);

    expect(firstResult).toBe(1.23);
    expect(secondResult).toBe(1.23);
    expect(fetchRate).toHaveBeenCalledTimes(1);
  });
});
