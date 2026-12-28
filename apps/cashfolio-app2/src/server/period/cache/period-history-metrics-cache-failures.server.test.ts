import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toMoney } from "../../../shared/money";
import { toNumericMoney } from "../../money-boundary";
import {
  cleanupHistoryMetricsCache,
  createMetrics,
  getOrLoadPeriodHistoryPointMetrics,
  getRedisClient,
  loadPeriodHistoryPointMetricsWithCacheability,
  redisClient,
  resetHistoryMetricsCache,
} from "./period-history-metrics-cache.server.test-support";

describe("period history metrics cache", () => {
  beforeEach(resetHistoryMetricsCache);
  afterEach(cleanupHistoryMetricsCache);

  it("preserves exact totals and scope IDs across a cold load, warm hit and Redis read failure", async () => {
    const request = {
      accountBookId: "book-1",
      period: "2026-04",
      metricScopeFilter: { metric: "income", scope: "account:salary" },
    } as const;
    const income = "9007199254740993.0123456789";
    const scopes = [
      { value: "account:salary", label: "Work / Salary", kind: "account" },
    ];
    loadPeriodHistoryPointMetricsWithCacheability.mockResolvedValue({
      metrics: createMetrics({
        income: toMoney(income),
        scopedMetricValue: toMoney(income),
        scopeOptions: { ...createMetrics().scopeOptions, income: scopes },
      }),
      cacheableFromPermanentValuationCache: true,
    });

    const cold = await getOrLoadPeriodHistoryPointMetrics(request);
    const warm = await getOrLoadPeriodHistoryPointMetrics(request);
    expect(loadPeriodHistoryPointMetricsWithCacheability).toHaveBeenCalledTimes(
      1,
    );
    redisClient.get.mockRejectedValueOnce(new Error("Redis offline"));
    const fallback = await getOrLoadPeriodHistoryPointMetrics(request);
    expect(loadPeriodHistoryPointMetricsWithCacheability).toHaveBeenCalledTimes(
      2,
    );
    for (const result of [cold, warm, fallback]) {
      expect(result.income.toString()).toBe(income);
      expect(result.scopedMetricValue?.toString()).toBe(income);
      expect(result.scopeOptions.income).toEqual(scopes);
    }
  });

  it("computes uncached when redis is unavailable", async () => {
    getRedisClient.mockResolvedValueOnce(null);

    const result = await getOrLoadPeriodHistoryPointMetrics({
      accountBookId: "book-1",
      period: "2026-04",
    });

    expect(toNumericMoney(result)).toEqual(toNumericMoney(createMetrics()));
    expect(redisClient.setEx).not.toHaveBeenCalled();
  });
});
