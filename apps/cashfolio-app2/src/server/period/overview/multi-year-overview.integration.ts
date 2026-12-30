import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  usePeriodDatabase,
  writer,
} from "../base-data/period-database.test-support";
import {
  householdAccounts,
  householdTransactions,
} from "../../../staging-seed/dataset-household";
import { book } from "../../../staging-seed/dataset-model";
import { insertSeedBooks } from "../../../staging-seed/writer";
import { withUserResourceRequest } from "../../test-support/resource-request";
import { withHistoryDiagnostics } from "../../history-performance.server";

// Exercise real snapshot reads and cache serialization without external services.
// The test database fixture supplies deterministic local quotes.
const cache = vi.hoisted(() => new Map<string, string>());
vi.mock("../../../redis.server", () => ({
  getRedisClient: async () => ({
    get: async (key: string) => cache.get(key) ?? null,
    setEx: async (key: string, _ttl: number, data: string) =>
      cache.set(key, data),
    sAdd: async () => 1,
    expire: async () => 1,
    set: async () => "OK",
  }),
}));

async function createHousehold() {
  const today = new Date("2026-07-15");
  const household = book(
    "household",
    "Overview benchmark",
    new Date("2015-01-01"),
  );
  householdAccounts(household);
  householdTransactions(household, today);
  const user = await writer.user.findUniqueOrThrow({
    where: { externalId: "fixture-owner" },
    select: { id: true },
  });
  const result = await writer.$transaction(
    (tx) => insertSeedBooks(tx, { today, books: [household] }, [user]),
    { timeout: 120_000 },
  );
  return result.books[0];
}

async function measure(
  accountBookId: string,
  period: string,
  expected: number,
) {
  const { loadPeriodOverview } = await import("./period-overview.server");
  const response = await withUserResourceRequest("benchmark", async () => {
    await withHistoryDiagnostics(async (diagnostics) => {
      const start = performance.now();
      const report = await loadPeriodOverview({ accountBookId, period });
      const ms = Math.round(performance.now() - start);
      const operations = Object.entries(diagnostics?.operations ?? {});
      const dbOperations = operations
        .filter(([key]) => key.startsWith("db."))
        .reduce((total, [, op]) => total + op.count, 0);
      expect(dbOperations).toBeGreaterThan(0);
      console.info("Synthetic overview", {
        period,
        ms,
        dbOperations,
        serialized: !!diagnostics?.operations.baseSerialization,
        equityBookings: report.bookingsCount,
        cacheEntries: cache.size,
        responseBytes: Buffer.byteLength(JSON.stringify(report)),
        peakRssKiB: process.resourceUsage().maxRSS,
      });
      expect(report.multiYear).toEqual({
        requestedYears: 10,
        yearCount: 10,
        monthCount: 120,
      });
      expect(report.bookingsCount).toBe(expected);
      expect(report.skippedBookingsCount).toBe(0);
      expect(ms).toBeLessThan(60_000);
    });
  });
  expect(response.status).toBe(200);
}

describe.runIf(process.env.PERIOD_OVERVIEW_BENCHMARK === "1")(
  "busy multi-year overview",
  () => {
    beforeAll(() => {
      vi.stubEnv("PERIOD_BASE_CACHE_ENV", "benchmark");
      vi.stubEnv("HISTORY_PERF_LOG", "1");
    });
    usePeriodDatabase();

    it("reads every equity booking with a cold cache and on repeat", async () => {
      const { id, accounts, transactions, bookings } = await createHousehold();
      console.info("Synthetic household", { accounts, transactions, bookings });
      const expected = await writer.booking.count({
        where: {
          accountBookId: id,
          date: { gte: new Date("2016-01-01"), lt: new Date("2026-01-01") },
          account: {
            equityAccountSubtype: { in: ["INCOME", "EXPENSE", "GAIN_LOSS"] },
          },
        },
      });
      expect(expected).toBeGreaterThan(1000);
      await measure(id, "10y-2025", expected);
      await measure(id, "10y-2025", expected);
    }, 240_000);
  },
);
