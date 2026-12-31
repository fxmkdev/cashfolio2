import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "../../test-support/deferred";
import {
  cleanupBaseDataCache,
  periodBaseCache,
  prisma,
  redisClient,
  redisState,
  resetBaseDataCache,
} from "./period-base-data-cache.server.test-support";

function openBook(start: string) {
  prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
    classificationSchemes: [],
    referenceCurrency: "CHF",
    periodCacheRevision: "0",
    startDate: new Date(start),
  });
}

function load(period: string) {
  return periodBaseCache.getOrLoadPeriodBaseData({
    accountBookId: "book-1",
    period,
    includeFlow: true,
  });
}

describe("multi-year report cache", () => {
  beforeEach(() => {
    resetBaseDataCache();
    openBook("2023-07-15");
  });
  afterEach(cleanupBaseDataCache);

  it("separates lifetime identities at New Year and rolls only All Time at midnight", async () => {
    openBook("2024-01-01");
    vi.setSystemTime(new Date("2026-01-01T23:59:59Z"));
    const names = [
      "all-time",
      "all-complete-years",
      "all-time_2024-01-01_2025-12-31",
      "all-complete-years_2024-01-01_2025-12-31",
    ];
    const first = await Promise.all(names.map(load));
    expect(first.map((entry) => entry.periodValue)).toEqual(names);
    expect(await Promise.all(names.map(load))).toEqual(first);
    expect(prisma.$transaction).toHaveBeenCalledTimes(4);
    vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
    const next = await Promise.all(names.map(load));
    expect(next[0].selection.to).toEqual(new Date("2026-01-01"));
    expect(next.slice(1)).toEqual(first.slice(1));
    expect(prisma.$transaction).toHaveBeenCalledTimes(5);
    openBook("2024-01-02");
    expect((await load("all-complete-years")).selection.from).toEqual(
      new Date("2025-01-01"),
    );
  });

  it("isolates equal date ranges and reuses only the same request", async () => {
    const values = [
      "last-3-years",
      "last-5-years",
      "last-10-years",
      "5y-2025",
      "3y-2025",
      "10y-2025",
    ];
    const cold = await Promise.all(values.map(load));
    const warm = await Promise.all(values.map(load));
    expect(warm).toEqual(cold);
    expect(cold.map((entry) => entry.selection.periodValue)).toEqual(values);
    expect(
      cold.map((entry) => entry.selection.multiYear?.requestedYears),
    ).toEqual([3, 5, 10, 5, 3, 10]);
    for (const { selection } of cold)
      expect(selection.multiYear?.yearCount).toBe(2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(values.length);
  });

  it.each(["last-5-years", "5y-2026", "all-complete-years"])(
    "freezes %s before crossing UTC New Year during Redis lookup",
    async (period) => {
      const ready = deferred(),
        release = deferred();
      redisClient.get.mockImplementationOnce(async () => {
        ready.resolve();
        await release.promise;
        return null;
      });
      vi.setSystemTime(new Date("2026-12-31T23:59:59Z"));
      const first = load(period);
      await ready.promise;
      vi.setSystemTime(new Date("2027-01-01T00:00:00Z"));
      const second = load(period);
      release.resolve();
      const [old, current] = await Promise.all([first, second]);
      expect(old.selection.year).toBe(2025);
      expect(current.selection.year).toBe(2026);
      expect(await load(period)).toEqual(current);
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    },
  );

  it("isolates changed book bounds even when the dates and revision match", async () => {
    const ready = deferred(),
      release = deferred();
    prisma.accountGroup.findMany.mockImplementationOnce(async () => {
      ready.resolve();
      await release.promise;
      return [];
    });
    const first = load("5y-2025");
    await ready.promise;
    openBook("2023-08-01");
    const second = load("5y-2025");
    release.resolve();
    const [old, current] = await Promise.all([first, second]);
    expect(old.selection.minPeriodDate).toEqual(new Date("2023-07-15"));
    expect(current.selection.minPeriodDate).toEqual(new Date("2023-08-01"));
    expect(await load("5y-2025")).toEqual(current);
    openBook("2024-01-02");
    expect((await load("5y-2025")).selection.multiYear?.yearCount).toBe(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
  });

  it("rejects a cached divisor inconsistent with the effective dates", async () => {
    const cold = await load("5y-2025");
    const [key, , encoded] = redisClient.setEx.mock.calls[0]!;
    const invalid = JSON.parse(encoded);
    invalid.selection.multiYear.monthCount = 60;
    redisState.kv.set(key, JSON.stringify(invalid));
    expect(await load("5y-2025")).toEqual(cold);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });
});
