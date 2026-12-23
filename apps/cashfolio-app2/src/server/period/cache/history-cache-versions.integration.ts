import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fromUtcPlainDate,
  toUtcPlainDate,
} from "../../../shared/temporal-adapters";
import {
  bookId,
  day,
  deposit,
  loadSnapshot,
  usePeriodDatabase,
  writer,
} from "../base-data/period-database.test-support";
import { seedMonthlyHistory } from "../base-data/period-base-data-parity.test-support";

// Keep the real History codec and cache keys. Each miss in the parity test
// gets an explicit PostgreSQL snapshot, so no base cache or live Redis is used.
const entries = vi.hoisted(() => new Map<string, string>());
vi.mock("../../../redis.server", () => {
  const redis = {
    get: (key: string) => entries.get(key) ?? null,
    mGet: (keys: string[]) => keys.map((key) => entries.get(key) ?? null),
    setEx: (key: string, _ttl: number, value: string) =>
      entries.set(key, value),
  };
  return { getRedisClient: async () => redis };
});

const periods = [
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026",
] as const;
type Period = (typeof periods)[number];

async function checkHistory(firstMiss: Period | "none") {
  const { readPeriodHistoryMetricsBatch } =
    await import("./period-history-metrics-cache.server");
  const { loadPeriodHistoryPointContext } =
    await import("../history/period-history-point-context.server");
  const { loadPeriodHistoryPointMetrics } =
    await import("../history/period-history-point-metrics.server");
  const context = await loadPeriodHistoryPointContext({
    accountBookId: bookId,
  });
  const misses =
    firstMiss === "none" ? [] : periods.slice(periods.indexOf(firstMiss));
  const scoped = { metric: "netWorth", scope: "account:cash" } as const;
  const batches = [];
  for (const metricScopeFilter of [undefined, scoped]) {
    const batch = await readPeriodHistoryMetricsBatch({
      accountBookId: bookId,
      periods: [...periods],
      generation: context.revision,
      historyVersions: context.historyVersions,
      metricScopeFilter,
    });
    expect([...batch.missingPeriods]).toEqual(misses);
    batches.push({ batch, metricScopeFilter });
  }
  for (const period of periods) {
    const { data: baseData } = await loadSnapshot({
      accountBookId: bookId,
      period,
    });
    for (const { batch, metricScopeFilter } of batches) {
      const input = { accountBookId: bookId, period, metricScopeFilter };
      const fresh = await loadPeriodHistoryPointMetrics({ ...input, baseData });
      expect(await batch.load(input, baseData)).toEqual(fresh);
    }
  }
}

describe("History cache invalidation against disposable PostgreSQL", () => {
  usePeriodDatabase();
  beforeEach(() => {
    entries.clear();
  });
  beforeAll(() => {
    vi.stubEnv("PERIOD_BASE_CACHE_ENV", "history-parity");
  });

  it("refreshes clearing and subsequent balances on moves and cascading deletion", async () => {
    await seedMonthlyHistory(writer, bookId);
    await checkHistory("2026-01");
    await checkHistory("none");
    const move = async (id: string, date: string) =>
      writer.booking.update({
        where: { id_accountBookId: { accountBookId: bookId, id } },
        data: { date: new Date(date) },
      });
    // Moving May's leg changes the April clearing balance.
    await move("pending1", "2026-04-30");
    await checkHistory("2026-04");
    await move("pending1", "2026-05-01");
    await checkHistory("2026-04");
    await move("pending0", "2026-03-01");
    await checkHistory("2026-03");
    await move("pending0", "2026-04-30");
    await checkHistory("2026-03");
    await writer.transaction.delete({
      where: { id_accountBookId: { accountBookId: bookId, id: "pending" } },
    });
    await checkHistory("2026-04");
  });

  it("preserves January through creation, edits and replacement of a February deposit", async () => {
    await checkHistory("2026-01");
    await writer.transaction.create({ data: deposit("extra") });
    await checkHistory("2026-02");
    await writer.booking.updateMany({
      where: { accountBookId: bookId, transactionId: "extra" },
      data: { value: { multiply: 2 } },
    });
    await checkHistory("2026-02");
    // The editor replaces the bookings around the header update.
    await writer.$transaction(async (tx) => {
      const where = { accountBookId: bookId, transactionId: "extra" };
      const legs = await tx.booking.findMany({ where });
      await tx.booking.deleteMany({ where });
      await tx.transaction.update({
        where: { id_accountBookId: { accountBookId: bookId, id: "extra" } },
        data: { description: "Moved to May" },
      });
      await tx.booking.createMany({
        data: legs.map((leg) => ({ ...leg, date: new Date("2026-05-01") })),
      });
    });
    await checkHistory("2026-02");
  });

  it("recalculates every point after opening balance or structural changes", async () => {
    await seedMonthlyHistory(writer, bookId);
    await checkHistory("2026-01");
    await writer.booking.updateMany({
      where: { accountBookId: bookId, transactionId: "start" },
      data: { value: { multiply: 2 } },
    });
    await checkHistory("2026-01");
    await checkHistory("none");
    await writer.$executeRaw`UPDATE "AccountBook" SET "periodCacheRevision" = gen_random_uuid() WHERE id = ${bookId}`;
    await checkHistory("2026-01");
    await writer.booking.updateMany({
      where: { accountBookId: bookId, transactionId: "gain" },
      data: { value: { multiply: 2 } },
    });
    await checkHistory("2026-04");
    await writer.account.update({
      where: { id_accountBookId: { id: "cash", accountBookId: bookId } },
      data: { name: "Changed scope" },
    });
    await checkHistory("2026-01");
  });

  it("considers the remaining legs of both transactions on reassignment", async () => {
    for (const id of ["early", "late", "pair"]) {
      await writer.transaction.create({ data: deposit(id) });
    }
    const pair = {
      accountBookId: bookId,
      id: { in: ["pair-cash", "pair-income"] },
    };
    await writer.booking.updateMany({
      where: { accountBookId: bookId, transactionId: "late" },
      data: { date: new Date("2026-04-01") },
    });
    await writer.booking.updateMany({
      where: pair,
      data: { date: new Date("2026-05-01"), transactionId: "early" },
    });
    await checkHistory("2026-01");
    // Only May rows move. February belongs to the old transaction on the
    // first move and to the new transaction on the way back.
    for (const transactionId of ["late", "early"]) {
      await writer.booking.updateMany({ where: pair, data: { transactionId } });
      await checkHistory("2026-02");
    }
  });

  it("retires every version when a 257th boundary would be needed", async () => {
    await writer.transaction.create({ data: deposit("moving") });
    const start = toUtcPlainDate(day);
    const move = (months: number) =>
      writer.booking.updateMany({
        where: { accountBookId: bookId, transactionId: "moving" },
        data: { date: fromUtcPlainDate(start.add({ months })) },
      });
    // Each move invalidates from the previous month, starting in February.
    for (let month = 1; month <= 256; month++) await move(month);
    await checkHistory("2026-01");
    await checkHistory("none");
    await move(257);
    await checkHistory("2026-01");
  });
});
