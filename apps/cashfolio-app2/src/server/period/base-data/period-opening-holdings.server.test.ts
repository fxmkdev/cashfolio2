import { describe, expect, it, vi } from "vitest";
import { AccountType, Unit } from "../../../.prisma-client/enums";
import { toMoney } from "../../../shared/money";

const tx = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  accountBook: { findUniqueOrThrow: vi.fn() },
  accountGroup: { findMany: vi.fn().mockResolvedValue([]) },
  account: { findMany: vi.fn() },
  booking: { groupBy: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
  transaction: { findMany: vi.fn().mockResolvedValue([]) },
}));
vi.mock("../../../prisma.server", () => ({
  prisma: {
    $transaction: async (read: (db: typeof tx) => Promise<unknown>) => read(tx),
  },
}));
vi.mock("../../valuation/rate-lookups.server", () => {
  const rate = ({ date }: { date: Date }) =>
    toMoney(
      date.getTime() === new Date("2026-02-11").getTime() ? "0.8" : "0.9",
    );
  return {
    getCurrencyExchangeRate: async (args: { date: Date }) => rate(args),
    getCurrencyExchangeRateDetails: async (args: { date: Date }) => ({
      rate: rate(args),
      source: "timeSeries",
    }),
  };
});

import { loadPeriodOverview } from "../overview/period-overview.server";
import { loadPeriodHistoryPointMetrics } from "../history/period-history-point-metrics.server";
import {
  loadPeriodBaseDataSnapshot,
  loadPeriodBaseDataSnapshots,
} from "./period-base-data-loader.server";

describe("partial opening periods", () => {
  tx.accountBook.findUniqueOrThrow.mockResolvedValue({
    classificationSchemes: [],
    referenceCurrency: "CHF",
    startDate: new Date("2026-02-12"),
    periodCacheRevision: "revision",
  });
  tx.account.findMany.mockImplementation(async ({ where }) =>
    where.type === AccountType.EQUITY
      ? []
      : [
          {
            id: "usd",
            name: "USD Cash",
            groupId: null,
            type: AccountType.BALANCE,
            unit: Unit.CURRENCY,
            currency: "USD",
            cryptocurrency: null,
            symbol: null,
            tradeCurrency: null,
            isCashAccount: true,
          },
        ],
  );
  it.each(["2026-02", "2026"])(
    "revalues idle opening holdings from the day before a partial %s period",
    async (period) => {
      const openingDay = new Date("2026-02-11");
      tx.booking.groupBy.mockImplementation(async ({ where }) =>
        where.date?.lt > openingDay
          ? [{ accountId: "usd", _sum: { value: "100" } }]
          : [],
      );
      const args = { accountBookId: "book", period };
      const { data: baseData } = await loadPeriodBaseDataSnapshot({
        ...args,
        includeFlow: true,
      });
      const { stats, flowOfFunds } = await loadPeriodOverview({
        ...args,
        baseData,
      });
      for (const scope of [flowOfFunds.all, flowOfFunds.cash]) {
        expect(scope).toMatchObject({
          opening: 80,
          closing: 90,
          movement: 0,
          valuation: 10,
          change: 10,
          difference: 0,
          allocationDifference: 0,
          partial: false,
        });
        expect(scope.allocation.accountStructure).toMatchObject([
          { movement: 0, valuation: 10 },
        ]);
      }
      expect(stats).toMatchObject({
        savings: 0,
        gainsLosses: 10,
        totalReturn: 10,
        endOfPeriodNetWorth: 90,
      });
      const history = await loadPeriodBaseDataSnapshot(args);
      expect(history.data.selection.initialHoldingDate).toEqual(openingDay);
      const metrics = await loadPeriodHistoryPointMetrics({
        ...args,
        baseData: history.data,
      });
      expect(metrics.gainsLosses.toNumber()).toBe(10);
      expect(metrics.totalReturn.toNumber()).toBe(10);
    },
  );

  it("includes opening holdings in the first partial History bucket only once", async () => {
    tx.booking.groupBy.mockResolvedValue([]);
    tx.$queryRaw.mockResolvedValue([
      { accountId: "usd", bucket: 0, balance: "100" },
    ]);
    const snapshots = await loadPeriodBaseDataSnapshots({
      accountBookId: "book",
      periods: ["2026-02", "2026-03"],
    });
    expect(tx.$queryRaw.mock.calls[0]).toContainEqual(
      expect.objectContaining({
        values: ["2026-02-12T00:00:00.000Z", "2026-03-01T00:00:00.000Z"],
      }),
    );
    const metrics = await Promise.all(
      snapshots.map(({ data }) =>
        loadPeriodHistoryPointMetrics({
          accountBookId: "book",
          baseData: data,
        }),
      ),
    );
    expect(metrics.map((m) => m.gainsLosses.toNumber())).toEqual([10, 0]);
  });
});
