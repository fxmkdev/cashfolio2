import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAssetClassIds } from "../../../shared/classification/asset-class";
import { toNumericMoney } from "../../money-boundary";
import {
  cleanupBaseDataCache,
  invalidatePeriodBaseDataCacheForAccountBook,
  periodBaseCache,
  prisma,
  redisClient,
  redisState,
  resetBaseDataCache,
} from "./period-base-data-cache.server.test-support";

describe("period base-data cache", () => {
  beforeEach(resetBaseDataCache);
  afterEach(cleanupBaseDataCache);

  it("loads on miss, stores with env-scoped key, and reuses cached hit", async () => {
    const first = await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "2026-02",
    });
    const second = await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "2026-02",
    });

    expect(prisma.accountGroup.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(redisClient.setEx).toHaveBeenCalledTimes(1);
    const [entryKey] = redisClient.setEx.mock.calls[0] ?? [];
    expect(entryKey).toContain(
      "period:base:v14:preview-app-123:book-1:0:2026-02",
    );

    expect(first.selection.from).toBeInstanceOf(Date);
    expect(first.baseAssetLiabilityAccounts[0].assetClassId).toBe(
      defaultAssetClassIds.EQUITIES,
    );
    expect(second.baseAssetLiabilityAccounts[0].assetClassId).toBe(
      defaultAssetClassIds.EQUITIES,
    );
    expect(second.selection.from).toBeInstanceOf(Date);
    expect(second.baseAssetLiabilityAccounts[0].trackingMethod).toBe(
      "INDIVIDUAL_UNITS",
    );
  });

  it.each(["2026", "12m-2026-12"])(
    "limits %s posting counts to the report snapshot",
    async (period) => {
      const request = {
        accountBookId: "book-1",
        period,
        now: new Date("2027-01-02"),
      };
      await periodBaseCache.getOrLoadPeriodBaseData(request);
      expect(prisma.booking.groupBy).not.toHaveBeenCalledWith(
        expect.objectContaining({ _count: expect.anything() }),
      );
      await periodBaseCache.getOrLoadPeriodBaseData({
        ...request,
        includeFlow: true,
      });
      for (const cutoff of ["2026-01-01", "2027-01-01"]) {
        expect(prisma.booking.groupBy).toHaveBeenCalledWith(
          expect.objectContaining({
            _count: { _all: true },
            where: expect.objectContaining({ date: { lt: new Date(cutoff) } }),
          }),
        );
      }
    },
  );

  it.each(["2025", "last-year", "ytd", "12m-2025-12"])(
    "keeps %s report activity separate from legacy inputs",
    async (period) => {
      const request = { accountBookId: "book-1", period, includeFlow: true };
      await periodBaseCache.getOrLoadPeriodBaseData(request);
      await periodBaseCache.getOrLoadPeriodBaseData(request);
      expect(redisClient.setEx.mock.calls[0]?.[0]).toMatch(/:report:3$/);
      expect(redisClient.setEx).toHaveBeenCalledTimes(1);
    },
  );

  it("isolates Report opening inputs and validates their revision on reuse", async () => {
    const request = { accountBookId: "book-1", period: "2026-02" };
    const scalar = await periodBaseCache.getOrLoadPeriodBaseData(request);
    const report = await periodBaseCache.getOrLoadPeriodBaseData({
      ...request,
      includeFlow: true,
    });
    const warm = await periodBaseCache.getOrLoadPeriodBaseData({
      ...request,
      includeFlow: true,
    });
    expect(scalar.flowOpening).toBeUndefined();
    expect(report.flowOpening?.revision).toBe("0");
    expect(warm.flowOpening).toEqual(report.flowOpening);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(redisClient.setEx.mock.calls[1]?.[0]).toMatch(/2026-02:report$/);
  });

  it("invalidates all cached period entries for one account book in one namespace", async () => {
    redisState.kv.set("period:base:v14:preview-app-123:book-1:0:2026-01", "{}");
    redisState.kv.set("period:base:v14:preview-app-123:book-1:0:2026-02", "{}");
    redisState.kv.set("period:base:v14:preview-app-123:book-2:0:2026-02", "{}");
    redisState.sets.set(
      "period:base:index:v14:preview-app-123:book-1:0",
      new Set([
        "period:base:v14:preview-app-123:book-1:0:2026-01",
        "period:base:v14:preview-app-123:book-1:0:2026-02",
      ]),
    );

    await invalidatePeriodBaseDataCacheForAccountBook("book-1");

    expect(
      toNumericMoney(
        redisState.kv.has("period:base:v14:preview-app-123:book-1:0:2026-01"),
      ),
    ).toBe(false);
    expect(
      toNumericMoney(
        redisState.kv.has("period:base:v14:preview-app-123:book-1:0:2026-02"),
      ),
    ).toBe(false);
    expect(
      toNumericMoney(
        redisState.kv.has("period:base:v14:preview-app-123:book-2:0:2026-02"),
      ),
    ).toBe(true);
    expect(redisClient.set).toHaveBeenCalledTimes(1);
    expect(toNumericMoney(redisClient.set.mock.calls[0]?.[0])).toBe(
      "period:base:generation:v1:preview-app-123:book-1",
    );
  });

  it("keeps empty MTD separate from the first completed day in cache", async () => {
    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "mtd",
    });

    const [firstKey] = redisClient.setEx.mock.calls[0] ?? [];
    expect(firstKey).toContain(
      "period:base:v14:preview-app-123:book-1:0:month:2026-05-01:2026-04-30",
    );

    vi.setSystemTime(new Date("2026-05-02T00:00:00.000Z"));
    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "mtd",
    });
    const [secondKey] = redisClient.setEx.mock.calls[1] ?? [];
    expect(secondKey).toContain(
      "period:base:v14:preview-app-123:book-1:0:month:2026-05-01:2026-05-01",
    );
  });

  it("keys explicit current periods with a UTC-day discriminator", async () => {
    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "2026-05",
    });
    const [firstKey] = redisClient.setEx.mock.calls[0] ?? [];
    expect(firstKey).toContain(
      "period:base:v14:preview-app-123:book-1:0:2026-05:2026-05-01",
    );

    vi.setSystemTime(new Date("2026-05-02T12:00:00.000Z"));
    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "2026-05",
    });
    const [secondKey] = redisClient.setEx.mock.calls[1] ?? [];
    expect(secondKey).toContain(
      "period:base:v14:preview-app-123:book-1:0:2026-05:2026-05-02",
    );
  });

  it("refreshes a cached pre-start rolling link when the first month closes in UTC", async () => {
    const { getPeriodInflightCacheKey } = await import("./period-cache.server");
    const startDate = new Date("2026-07-15");
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      classificationSchemes: [],
      referenceCurrency: "CHF",
      periodCacheRevision: "0",
      startDate,
    });
    const request = {
      accountBookId: "book-1",
      period: "12m-2026-06",
      includeFlow: true,
    };
    vi.setSystemTime(new Date("2026-07-31T23:59:59Z"));
    const julyKey = getPeriodInflightCacheKey(request.period);
    const cold = await periodBaseCache.getOrLoadPeriodBaseData(request);
    const warm = await periodBaseCache.getOrLoadPeriodBaseData(request);
    expect(cold.selection.isBeforeAccountBookStart).toBe(true);
    expect(warm.selection).toEqual(cold.selection);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    vi.setSystemTime(new Date("2026-08-01T00:00:00Z"));
    const refreshed = await periodBaseCache.getOrLoadPeriodBaseData(request);
    expect(refreshed.selection).toMatchObject({
      isBeforeAccountBookStart: false,
      from: startDate,
      to: new Date("2026-07-31"),
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(getPeriodInflightCacheKey(request.period)).not.toBe(julyKey);
  });

  it("only reads the database revision for month preset cache hits", async () => {
    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "mtd",
    });
    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "mtd",
    });

    expect(prisma.accountGroup.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenLastCalledWith({
      where: { id: "book-1" },
      select: { periodCacheRevision: true },
    });
  });

  it("switches generation after invalidation so old entries are not reused", async () => {
    redisState.kv.set(
      "period:base:v14:preview-app-123:book-1:0:month:2026-05-01:2026-05-01",
      JSON.stringify({ cached: true }),
    );
    redisState.sets.set(
      "period:base:index:v14:preview-app-123:book-1:0",
      new Set([
        "period:base:v14:preview-app-123:book-1:0:month:2026-05-01:2026-05-01",
      ]),
    );

    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      periodCacheRevision: "gen-2",
      classificationSchemes: [],
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01T00:00:00Z"),
    });
    await invalidatePeriodBaseDataCacheForAccountBook("book-1");

    await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: "book-1",
      period: "mtd",
    });

    expect(prisma.accountGroup.findMany).toHaveBeenCalledTimes(1);
    const [entryKey] = redisClient.setEx.mock.calls[0] ?? [];
    expect(entryKey).not.toContain(":0:month:2026-05-01:2026-05-01");
  });
});
