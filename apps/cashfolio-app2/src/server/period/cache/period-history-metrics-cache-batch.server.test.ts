import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import { encodeMoneyCache } from "../../money-cache-codec";
import { withUserResourceRequest } from "../../test-support/resource-request";
import { deferred } from "../../test-support/deferred";
import {
  cleanupHistoryMetricsCache,
  createMetrics,
  getOrLoadPeriodHistoryPointMetrics,
  getRedisClient,
  loadPeriodHistoryPointMetricsWithCacheability,
  prisma,
  readPeriodHistoryMetricsBatch,
  redisClient,
  redisState,
  resetHistoryMetricsCache,
} from "./period-history-metrics-cache.server.test-support";

const batchArgs = {
  accountBookId: "book-1",
  periods: ["2026-03", "2026-04"],
  generation: "gen-1",
};
const input = (period: string) => ({
  accountBookId: batchArgs.accountBookId,
  period,
});
const key = (period: string) =>
  `period:history:metrics:v19:preview-app-123:book-1:gen-1:${period}:total`;

describe("History batch metrics cache", () => {
  beforeEach(resetHistoryMetricsCache);
  afterEach(cleanupHistoryMetricsCache);

  it("isolates embedded pricing from annual and standalone scope lists", async () => {
    for (const valuationMode of [undefined, "annual", "embedded"] as const) {
      const args = { ...batchArgs, valuationMode };
      const batch = await readPeriodHistoryMetricsBatch(args);
      expect(batch.stats.hits).toBe(0);
      for (const period of args.periods) await batch.load(input(period));
      expect((await readPeriodHistoryMetricsBatch(args)).stats.hits).toBe(2);
    }
  });

  it("isolates annual report hits and recomputes incomplete points in mixed batches", async () => {
    const args = {
      ...batchArgs,
      periods: ["2024", "2025"],
      valuationMode: "annual" as const,
    };
    const incomplete = { flows: true, balances: true };
    const valuation = { expenses: "partial", netWorth: "unavailable" };
    loadPeriodHistoryPointMetricsWithCacheability.mockImplementation(
      async ({ period, valuationMode }) => ({
        metrics: createMetrics(
          period === "2024" && valuationMode ? { incomplete, valuation } : {},
        ),
        cacheableFromPermanentValuationCache:
          period !== "2024" || !valuationMode,
      }),
    );
    await getOrLoadPeriodHistoryPointMetrics(input("2024"));
    const cold = await readPeriodHistoryMetricsBatch(args);
    expect(cold.stats.hits).toBe(0);
    for (const year of args.periods) await cold.load(input(year));
    const warm = await readPeriodHistoryMetricsBatch(args);
    expect(warm.stats.hits).toBe(1);
    expect(await warm.load(input("2024"))).toMatchObject({
      incomplete,
      valuation,
    });
    expect(await warm.load(input("2025"))).toEqual(createMetrics());
    expect(warm.validUntil).toBe(0);
  });

  it.each([
    { incomplete: { flows: true, balances: false } },
    { incomplete: { flows: false, balances: true } },
    { valuation: { expenses: "partial" } },
    { valuation: { netWorth: "unavailable" } },
    {
      incomplete: { flows: true, balances: true },
      valuation: { expenses: "partial", netWorth: "unavailable" },
    },
  ])(
    "refreshes only the affected year after a quote becomes available (%j)",
    async (issues) => {
      const args = {
        ...batchArgs,
        periods: ["2024", "2025"],
        valuationMode: "annual" as const,
      };
      const annualKey = (year: string) =>
        key(year).replace(":total", ":annual:total");
      for (const year of args.periods)
        redisState.kv.set(
          annualKey(year),
          JSON.stringify(
            encodeMoneyCache(createMetrics(year === "2024" ? issues : {})),
          ),
        );
      const batch = await readPeriodHistoryMetricsBatch(args);
      expect(batch.stats).toMatchObject({ hits: 1, misses: 1 });
      expect([...batch.missingPeriods]).toEqual(["2024"]);
      for (const year of args.periods)
        expect(await batch.load(input(year))).toEqual(createMetrics());
      expect(
        loadPeriodHistoryPointMetricsWithCacheability,
      ).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          period: "2024",
          valuationMode: "annual" as const,
        }),
      );
      expect((await readPeriodHistoryMetricsBatch(args)).stats.hits).toBe(2);
    },
  );

  it.each([
    ["another-book", "2026-03"],
    ["book-1", "2026-04"],
  ])(
    "rejects a mismatched prefetched snapshot (%s, %s) before calculation",
    async (accountBookId, periodValue) => {
      const batch = await readPeriodHistoryMetricsBatch(batchArgs);
      const mismatched = { accountBookId, periodValue } as PeriodBaseData;
      await expect(batch.load(input("2026-03"), mismatched)).rejects.toThrow(
        "outside its cache batch",
      );
      expect(
        loadPeriodHistoryPointMetricsWithCacheability,
      ).not.toHaveBeenCalled();
      expect(redisClient.setEx).not.toHaveBeenCalled();
    },
  );

  it("caps browser reuse at the original point expiry and reloads expired metrics", async () => {
    const first = await readPeriodHistoryMetricsBatch(batchArgs);
    await first.load(input("2026-03"));
    expect(first.validUntil).toBe(Date.now() + 900_000);
    const expires = Date.now() + 86_400_000;
    vi.setSystemTime(expires - 100);
    const warm = await readPeriodHistoryMetricsBatch(batchArgs);
    await warm.load(input("2026-03"));
    expect(warm.validUntil).toBe(expires);
    vi.setSystemTime(expires);
    const stale = await readPeriodHistoryMetricsBatch(batchArgs);
    expect(stale.stats.hits).toBe(0);
    await stale.load(input("2026-03"));
    expect(loadPeriodHistoryPointMetricsWithCacheability).toHaveBeenCalledTimes(
      2,
    );
  });

  it("stops browser reuse at midnight even for an earlier stable point", async () => {
    await getOrLoadPeriodHistoryPointMetrics(input("2026-03"));
    vi.setSystemTime(new Date("2026-05-11T23:59:59Z"));
    const warm = await readPeriodHistoryMetricsBatch(batchArgs);
    await warm.load(input("2026-03"));
    expect(warm.stats.hits).toBe(1);
    expect(warm.validUntil).toBe(Date.now() + 1000);
  });

  it("expires pre-publication results at the cutoff and excludes legacy entries from browser reuse", async () => {
    vi.setSystemTime(new Date("2026-05-11T00:04:30Z"));
    const early = await readPeriodHistoryMetricsBatch(batchArgs);
    await early.load(input("2026-03"));
    expect(early.validUntil).toBe(Date.now() + 30_000);
    vi.setSystemTime(new Date("2026-05-11T00:05:00Z"));
    redisState.kv.set(
      key("2026-04"),
      JSON.stringify(encodeMoneyCache(createMetrics())),
    );
    const after = await readPeriodHistoryMetricsBatch(batchArgs);
    expect(after.stats.hits).toBe(1);
    await after.load(input("2026-04"));
    expect(after.validUntil).toBe(0);
  });

  it("reads a warm batch with one MGET and no point reads, revisions, or calculations", async () => {
    for (const period of batchArgs.periods)
      await getOrLoadPeriodHistoryPointMetrics(input(period));
    vi.clearAllMocks();
    const batch = await readPeriodHistoryMetricsBatch(batchArgs);
    const points = await Promise.all(
      batchArgs.periods.map((period) => batch.load(input(period))),
    );
    expect(points).toEqual([createMetrics(), createMetrics()]);
    expect(redisClient.mGet).toHaveBeenCalledExactlyOnceWith(
      batchArgs.periods.map(key),
    );
    expect(redisClient.get).not.toHaveBeenCalled();
    expect(prisma.accountBook.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(
      loadPeriodHistoryPointMetricsWithCacheability,
    ).not.toHaveBeenCalled();
    expect(batch.stats).toMatchObject({
      hits: 2,
      misses: 0,
      uncacheablePoints: 0,
    });
  });

  it.each(["missing", "malformed", "oversized", "invalid"])(
    "calculates only the %s point",
    async (kind) => {
      redisState.kv.set(
        key("2026-03"),
        JSON.stringify(encodeMoneyCache(createMetrics())),
      );
      if (kind !== "missing")
        redisState.kv.set(
          key("2026-04"),
          kind === "malformed"
            ? "{"
            : kind === "oversized"
              ? " ".repeat(512 * 1024 + 1)
              : "{}",
        );
      const batch = await readPeriodHistoryMetricsBatch(batchArgs);
      await Promise.all(
        batchArgs.periods.map((period) => batch.load(input(period))),
      );
      expect(
        loadPeriodHistoryPointMetricsWithCacheability,
      ).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ period: "2026-04" }),
      );
      expect(batch.stats).toMatchObject({ hits: 1, misses: 1 });
    },
  );

  it("continues calculating after MGET fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    redisClient.mGet.mockRejectedValueOnce(new Error("Redis unavailable"));
    const batch = await readPeriodHistoryMetricsBatch(batchArgs);
    await Promise.all(
      batchArgs.periods.map((period) => batch.load(input(period))),
    );
    expect(loadPeriodHistoryPointMetricsWithCacheability).toHaveBeenCalledTimes(
      2,
    );
    vi.restoreAllMocks();
  });

  it("supports unavailable Redis and never persists non-permanent valuations", async () => {
    getRedisClient.mockResolvedValue(null);
    loadPeriodHistoryPointMetricsWithCacheability.mockResolvedValue({
      metrics: createMetrics(),
      cacheableFromPermanentValuationCache: false,
    });
    const batch = await readPeriodHistoryMetricsBatch(batchArgs);
    await batch.load(input("2026-03"));
    expect(batch.stats.uncacheablePoints).toBe(1);
    expect(batch.validUntil).toBe(0);
    expect(redisClient.setEx).not.toHaveBeenCalled();
    expect(prisma.accountBook.findUniqueOrThrow).not.toHaveBeenCalled();
  });

  it("never shares an unfinished historical miss across book revisions", async () => {
    const ready = deferred();
    const release = deferred();
    loadPeriodHistoryPointMetricsWithCacheability.mockImplementationOnce(
      async () => {
        ready.resolve();
        await release.promise;
        return {
          metrics: createMetrics(),
          cacheableFromPermanentValuationCache: true,
        };
      },
    );
    const load = async (generation: string) => {
      const batch = await readPeriodHistoryMetricsBatch({
        ...batchArgs,
        generation,
        historyVersions: { base: "stable", changes: [] },
      });
      await batch.load(input("2026-03"));
    };
    const first = withUserResourceRequest("user", () => load("gen-1"));
    await ready.promise;
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      periodCacheRevision: "gen-2",
    });
    const second = withUserResourceRequest("user", () => load("gen-2"));
    try {
      await vi.waitFor(() =>
        expect(
          loadPeriodHistoryPointMetricsWithCacheability,
        ).toHaveBeenCalledTimes(2),
      );
    } finally {
      release.resolve();
      await Promise.all([first, second]);
    }
    expect(redisClient.setEx).toHaveBeenCalledOnce();
  });

  it("skips writes if the book revision changed during a miss", async () => {
    const batch = await readPeriodHistoryMetricsBatch(batchArgs);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      periodCacheRevision: "new-revision",
    });
    await batch.load(input("2026-03"));
    expect(redisClient.setEx).not.toHaveBeenCalled();
  });

  it("keeps a shared miss alive for the remaining same-user subscriber", async () => {
    const ready = deferred();
    const release = deferred();
    loadPeriodHistoryPointMetricsWithCacheability.mockImplementation(
      async () => {
        ready.resolve();
        await release.promise;
        return {
          metrics: createMetrics(),
          cacheableFromPermanentValuationCache: true,
        };
      },
    );
    const controller = new AbortController();
    const load = async () => {
      const batch = await readPeriodHistoryMetricsBatch(batchArgs);
      await batch.load(input("2026-03"));
    };
    const first = withUserResourceRequest("user", load, controller.signal);
    await ready.promise;
    const second = withUserResourceRequest("user", load);
    try {
      await vi.waitFor(() => expect(redisClient.mGet).toHaveBeenCalledTimes(2));
      await vi.advanceTimersByTimeAsync(0);
      controller.abort();
      expect((await first).status).toBe(503);
      release.resolve();
      expect((await second).status).toBe(200);
      expect(
        loadPeriodHistoryPointMetricsWithCacheability,
      ).toHaveBeenCalledOnce();
    } finally {
      controller.abort();
      release.resolve();
      await Promise.allSettled([first, second]);
    }
  });
});
