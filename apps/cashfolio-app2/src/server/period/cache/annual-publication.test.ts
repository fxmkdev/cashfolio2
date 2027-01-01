import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanupHistoryMetricsCache,
  createMetrics,
  loadPeriodHistoryPointMetricsWithCacheability,
  readPeriodHistoryMetricsBatch,
  redisState,
  resetHistoryMetricsCache,
} from "./period-history-metrics-cache.server.test-support";
import { toMoney } from "../../../shared/money";
import { priceWork } from "../../valuation/history/scope.server";
import { createPriceWork } from "../../valuation/history/probe.server";

beforeEach(resetHistoryMetricsCache);
afterEach(cleanupHistoryMetricsCache);

it("does not give the delayed closing year a fresh cache lifetime across January 1 publication", async () => {
  const args = {
    accountBookId: "book-1",
    valuationMode: "annual" as const,
    periods: ["2024", "2025"],
    generation: "gen-1",
  };
  const point = (period: string) => ({
    accountBookId: args.accountBookId,
    period,
  });
  const early = createPriceWork("2025-12-30", {}, () => 0);
  const published = createPriceWork("2025-12-31", {}, () => 0);
  loadPeriodHistoryPointMetricsWithCacheability.mockImplementation(async () => {
    const close =
      priceWork.getStore()?.publication === "2025-12-30" ? 91.5 : 107.75;
    return {
      metrics: createMetrics({ netWorth: toMoney(close) }),
      cacheableFromPermanentValuationCache: true,
    };
  });
  vi.setSystemTime(new Date("2026-01-01T00:04:59Z"));
  await priceWork.run(early, async () => {
    const batch = await readPeriodHistoryMetricsBatch(args);
    await batch.load(point("2024"));
    expect(redisState.kv.size).toBe(1);
    vi.setSystemTime(new Date("2026-01-01T00:05:00Z"));
    expect((await batch.load(point("2025"))).netWorth).toEqual(toMoney("91.5"));
    expect(batch.validUntil).toBe(0);
    expect(redisState.kv.size).toBe(1);
  });
  await priceWork.run(published, async () => {
    const batch = await readPeriodHistoryMetricsBatch(args);
    expect(batch.stats.hits).toBe(0);
    expect((await batch.load(point("2025"))).netWorth).toEqual(
      toMoney("107.75"),
    );
    expect((await readPeriodHistoryMetricsBatch(args)).stats.hits).toBe(1);
  });
});
