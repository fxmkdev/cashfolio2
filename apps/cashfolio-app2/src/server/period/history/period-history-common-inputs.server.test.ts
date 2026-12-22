import { deferred } from "../../test-support/deferred";
import { withUserResourceRequest } from "../../test-support/resource-request";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountType, Unit } from "../../../.prisma-client/enums";
import { loadPeriodBaseDataSnapshot } from "../base-data/period-base-data-loader.server";
import { PeriodRevisionChanged } from "../base-data/period-common-inputs.server";
import { readPeriodHistoryMetricsBatch } from "../cache/period-history-metrics-cache.server";
import { getOrLoadPeriodBaseData } from "../cache/period-base-data-cache.server";
import { loadHistoryBatchPoints } from "./period-history-batch.server";
import { validateHistoryInput } from "./period-history-input";
import {
  loadHistoryCommonInputs,
  loadPeriodHistoryPointContext,
} from "./period-history-point-context.server";

const prisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
  accountBook: { findUniqueOrThrow: vi.fn() },
  account: { findMany: vi.fn() },
  accountGroup: { findMany: vi.fn() },
  accountClassification: { findMany: vi.fn() },
  booking: { findMany: vi.fn(), groupBy: vi.fn() },
  transaction: { findMany: vi.fn() },
}));
const redis = vi.hoisted(() => {
  const entries = new Map<string, string>();
  return {
    entries,
    get: vi.fn(async (key: string) => entries.get(key) ?? null),
    mGet: vi.fn(async (keys: string[]) =>
      keys.map((key) => entries.get(key) ?? null),
    ),
    setEx: vi.fn(async (key: string, _ttl: number, value: string) =>
      entries.set(key, value),
    ),
    sAdd: vi.fn(),
    expire: vi.fn(),
    set: vi.fn(),
  };
});
const getRedisClient = vi.hoisted(() => vi.fn());
vi.mock("../../../prisma.server", () => ({ prisma }));
vi.mock("../../../redis.server", () => ({ getRedisClient }));
vi.mock("../period-conversion.server", () => ({
  convertBookingValueToReferenceDetails: async ({
    value,
  }: {
    value: unknown;
  }) => ({ value, source: "identity" }),
  getUnitToReferenceExchangeRateDetails: vi.fn(),
}));

const accountBookId = "book";
const periodValues = ["2026-01", "2026-02", "2026-03"];
const book = {
  periodCacheRevision: "first",
  referenceCurrency: "CHF",
  startDate: new Date("2026-01-01T00:00:00Z"),
  classificationSchemes: [
    { nodes: [{ id: "cash", name: "Cash", parentId: null, sortOrder: 0 }] },
  ],
};
const account = {
  id: "bank",
  name: "Bank",
  groupId: null,
  isCashAccount: true,
  type: AccountType.BALANCE,
  unit: Unit.CURRENCY,
  currency: "CHF",
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
  trackingMethod: "INDIVIDUAL_UNITS",
};

async function load() {
  const context = await loadPeriodHistoryPointContext({ accountBookId });
  return loadHistoryBatchPoints({
    data: validateHistoryInput({ accountBookId, granularity: "month" }),
    context,
    periodValues,
  });
}

describe("History batch calculation inputs", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-04-01T12:00:00Z"));
    vi.stubEnv("PERIOD_BASE_CACHE_ENV", "test");
    vi.clearAllMocks();
    redis.entries.clear();
    getRedisClient.mockResolvedValue(redis);
    prisma.$transaction.mockImplementation((read) => read(prisma));
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue(book);
    prisma.account.findMany.mockImplementation(({ where, select }) =>
      where.type === AccountType.EQUITY
        ? []
        : [
            select.classifications
              ? { ...account, classifications: [{ nodeId: "cash" }] }
              : account,
          ],
    );
    prisma.accountGroup.findMany.mockResolvedValue([]);
    prisma.accountClassification.findMany.mockResolvedValue([
      { accountId: "bank", nodeId: "cash" },
    ]);
    prisma.booking.groupBy.mockResolvedValue([
      { accountId: "bank", _sum: { value: "21.123456789123456789" } },
    ]);
    prisma.booking.findMany.mockResolvedValue([]);
    prisma.transaction.findMany.mockResolvedValue([]);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it("shares one set of metadata across cold points and the opening balance, then skips enrichment on warm hits", async () => {
    const cold = await load();
    expect(cold.stats.misses).toBe(3);
    expect(cold.openingBalancePoint?.netWorth.toString()).toBe("21.12");
    expect(cold.loadedPoints.map((point) => point.netWorth.toString())).toEqual(
      ["21.12", "21.12", "21.12"],
    );
    expect(prisma.accountGroup.findMany).toHaveBeenCalledOnce();
    expect(prisma.account.findMany).toHaveBeenCalledTimes(2);
    expect(
      prisma.accountClassification.findMany,
    ).toHaveBeenCalledExactlyOnceWith({
      where: { accountBookId, schemeId: "assetClass" },
      select: { accountId: true, nodeId: true },
    });
    expect(prisma.accountClassification.findMany).toHaveBeenCalledAfter(
      redis.mGet,
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(4);
    // Initial context, enrichment, then one snapshot guard and one pre-write check per point.
    expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledTimes(8);
    for (const [query] of prisma.accountBook.findUniqueOrThrow.mock.calls.slice(
      1,
    ))
      expect(query.select).toEqual({ periodCacheRevision: true });
    vi.clearAllMocks();
    const warm = await load();
    expect(warm.stats.hits).toBe(3);
    expect(warm.loadedPoints).toEqual(cold.loadedPoints);
    expect(prisma.account.findMany).toHaveBeenCalledOnce();
    expect(prisma.accountGroup.findMany).toHaveBeenCalledOnce();
    expect(prisma.accountClassification.findMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledOnce();

    for (const key of redis.entries.keys())
      if (key.includes("2026-02") && key.includes("metrics"))
        redis.entries.delete(key);
    vi.clearAllMocks();
    const mixed = await load();
    expect(mixed.stats).toMatchObject({ hits: 2, misses: 1 });
    expect(mixed.loadedPoints).toEqual(cold.loadedPoints);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledTimes(3);
  });

  it("reuses common inputs without Redis and matches the standalone snapshot exactly", async () => {
    getRedisClient.mockResolvedValue(null);
    expect((await load()).stats.misses).toBe(3);
    expect(prisma.account.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledTimes(5);
    expect(redis.setEx).not.toHaveBeenCalled();
    const context = await loadPeriodHistoryPointContext({ accountBookId });
    const commonInputs = await loadHistoryCommonInputs(context);
    const args = { accountBookId, period: "2026-01" };
    expect(Object.isFrozen(commonInputs.baseAssetLiabilityAccounts)).toBe(true);
    const shared = await loadPeriodBaseDataSnapshot({ ...args, commonInputs });
    expect(shared).toEqual(await loadPeriodBaseDataSnapshot(args));
    expect(shared.data.baseAssetLiabilityAccounts[0].assetClassId).toBe("cash");
    expect(shared.data.endOfPeriodRawBalances[0].rawBalance.toString()).toBe(
      "21.123456789123456789",
    );
    await expect(
      getOrLoadPeriodBaseData({
        ...args,
        accountBookId: "other",
        commonInputs,
      }),
    ).rejects.toThrow("another book");
  });

  it("rejects mismatched batch inputs before a cache read or calculation", async () => {
    const commonInputs = await loadHistoryCommonInputs(
      await loadPeriodHistoryPointContext({ accountBookId }),
    );
    const batch = await readPeriodHistoryMetricsBatch({
      accountBookId,
      periods: periodValues,
      generation: "second",
    });
    await expect(
      batch.load({ accountBookId, period: periodValues[0] }, commonInputs),
    ).rejects.toThrow("do not match");
    expect(redis.get).not.toHaveBeenCalled();
    expect(prisma.booking.groupBy).not.toHaveBeenCalled();
  });

  it("isolates strict History misses from standalone work and keeps a remaining subscriber alive", async () => {
    const commonInputs = await loadHistoryCommonInputs(
      await loadPeriodHistoryPointContext({ accountBookId }),
    );
    const started = deferred();
    const release = deferred();
    redis.get.mockImplementationOnce(async () => {
      started.resolve();
      await release.promise;
      return null;
    });
    const args = { accountBookId, period: "2026-01" };
    const loadPoint = async () => {
      await getOrLoadPeriodBaseData({ ...args, commonInputs });
    };
    const controller = new AbortController();
    const first = withUserResourceRequest("user", loadPoint, controller.signal);
    await started.promise;
    const second = withUserResourceRequest("user", loadPoint);
    const standalone = withUserResourceRequest("user", async () => {
      await getOrLoadPeriodBaseData(args);
    });
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(redis.get).toHaveBeenCalledTimes(2);
      controller.abort();
      expect((await first).status).toBe(503);
      expect((await standalone).status).toBe(200);
      release.resolve();
      expect((await second).status).toBe(200);
      expect(prisma.booking.groupBy).toHaveBeenCalledTimes(2);
    } finally {
      release.resolve();
      await Promise.allSettled([first, second, standalone]);
    }
  });

  it.each([1, 2])(
    "rejects a changed revision after %i metadata reads before calculating or caching a period",
    async (reads) => {
      for (let i = 0; i < reads; i++)
        prisma.accountBook.findUniqueOrThrow.mockResolvedValueOnce(book);
      prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
        ...book,
        periodCacheRevision: "second",
      });
      await expect(load()).rejects.toBeInstanceOf(PeriodRevisionChanged);
      expect(prisma.transaction.findMany).not.toHaveBeenCalled();
      expect(redis.setEx).not.toHaveBeenCalled();
    },
  );
});
