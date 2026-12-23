import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { withUserResourceRequest } from "../../test-support/resource-request";
import {
  cleanupBaseDataCache,
  getRedisClient,
  periodBaseCache,
  prisma,
  redisClient,
  resetBaseDataCache,
} from "./period-base-data-cache.server.test-support";

const args = {
  accountBookId: "book-1",
  generation: "0",
  periods: ["2026-01", "2026-02", "2026-03", "2026-04"],
};

describe("History base data", () => {
  beforeEach(resetBaseDataCache);
  afterEach(cleanupBaseDataCache);

  it("rolls balances through empty months in one snapshot and reuses the individual cache entries", async () => {
    prisma.$queryRaw.mockResolvedValue([
      { accountId: "asset-1", bucket: 0, balance: "1.00000000000000000001" },
      { accountId: "asset-1", bucket: 2, balance: "0" },
      { accountId: "asset-1", bucket: 4, balance: "-2" },
    ]);
    const rows = await periodBaseCache.getOrLoadHistoryBaseData(args);
    expect(
      rows.map((row) => row.endOfPeriodRawBalances[0].rawBalance.toString()),
    ).toEqual(["1.00000000000000000001", "0", "0", "-2"]);
    expect(rows.map((row) => row.periodValue)).toEqual(args.periods);
    expect(prisma.transaction.findMany).toHaveBeenCalledOnce();
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
    expect(prisma.booking.groupBy).not.toHaveBeenCalled();
    expect(redisClient.setEx).toHaveBeenCalledTimes(4);
    expect(
      await periodBaseCache.getOrLoadPeriodBaseData({
        accountBookId: args.accountBookId,
        period: "2026-03",
      }),
    ).toEqual(rows[2]);
    expect(await periodBaseCache.getOrLoadHistoryBaseData(args)).toEqual(rows);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
  });

  it("splits at a warm base entry and loads only adjacent misses together", async () => {
    const warm = await periodBaseCache.getOrLoadPeriodBaseData({
      accountBookId: args.accountBookId,
      period: "2026-02",
    });
    prisma.transaction.findMany.mockClear();
    const rows = await periodBaseCache.getOrLoadHistoryBaseData(args);
    expect(rows[1]).toEqual(warm);
    expect(prisma.transaction.findMany).toHaveBeenCalledTimes(2);
    expect(prisma.$queryRaw).toHaveBeenCalledOnce();
    expect(redisClient.setEx).toHaveBeenCalledTimes(4);
    expect(rows[3].selection.queryEndExclusive).toEqual(new Date("2026-05-01"));
  });

  it.each([true, false])(
    "rejects an intervening edit before querying balances or writing (Redis %s)",
    async (redis) => {
      if (!redis) getRedisClient.mockResolvedValue(null);
      await expect(
        periodBaseCache.getOrLoadHistoryBaseData({
          ...args,
          generation: "old",
        }),
      ).rejects.toMatchObject({ code: "history_revision_changed" });
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(redisClient.setEx).not.toHaveBeenCalled();
    },
  );

  it("preserves a shared snapshot conflict when RPC catches the rejection", async () => {
    const request = () =>
      withUserResourceRequest("user", async () => {
        // Start serializes handler failures before the request middleware runs.
        await periodBaseCache
          .getOrLoadHistoryBaseData({
            ...args,
            generation: "old",
          })
          .catch(() => {});
      });
    const responses = await Promise.all([request(), request()]);
    expect(prisma.$transaction).toHaveBeenCalledOnce();
    for (const response of responses) {
      expect(response.status).toBe(409);
      expect(response.headers.get("X-Cashfolio-Resource-Limit")).toBe(
        "history_revision_changed",
      );
      expect(response.headers.get("Retry-After")).toBe("0");
    }
    expect(redisClient.setEx).not.toHaveBeenCalled();
  });

  it("bounds the snapshot and checks adjacency without Redis", async () => {
    getRedisClient.mockResolvedValue(null);
    await expect(
      periodBaseCache.getOrLoadHistoryBaseData({
        ...args,
        periods: [...args.periods, "2026-05"],
      }),
    ).rejects.toThrow("size");
    expect(prisma.$transaction).not.toHaveBeenCalled();
    await expect(
      periodBaseCache.getOrLoadHistoryBaseData({
        ...args,
        periods: ["2026-01", "2026-03"],
      }),
    ).rejects.toThrow("adjacent");
    expect(await periodBaseCache.getOrLoadHistoryBaseData(args)).toHaveLength(
      4,
    );
    expect(redisClient.setEx).not.toHaveBeenCalled();
  });
});
