import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";

const tx = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  accountBook: { findUniqueOrThrow: vi.fn() },
  accountGroup: { findMany: vi.fn() },
  account: { findMany: vi.fn() },
  booking: { groupBy: vi.fn(), findMany: vi.fn() },
  transaction: { findMany: vi.fn() },
}));
const prisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  accountBook: { findUniqueOrThrow: vi.fn() },
  accountGroup: { findMany: vi.fn() },
  account: { findMany: vi.fn() },
  booking: { groupBy: vi.fn(), findMany: vi.fn() },
  transaction: { findMany: vi.fn() },
}));
vi.mock("../../../prisma.server", () => ({ prisma }));

import {
  loadPeriodBaseDataSnapshot,
  loadPeriodBaseDataSnapshots,
  loadPeriodBaseDataUncached,
} from "./period-base-data-loader.server";
import { loadTransferClearingUnitBuckets } from "../transfer-clearing/period-transfer-clearing-buckets.server";

describe("period database snapshot boundary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    prisma.$transaction.mockImplementation(async (read) => read(tx));
    tx.$executeRaw.mockResolvedValue(0);
    tx.accountBook.findUniqueOrThrow.mockResolvedValue({
      classificationSchemes: [],
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01T00:00:00Z"),
      periodCacheRevision: "snapshot-revision",
    });
    tx.accountGroup.findMany.mockResolvedValue([]);
    tx.account.findMany.mockImplementation(async ({ where }) =>
      where.type === AccountType.EQUITY
        ? [
            {
              id: "gain-loss",
              name: "Gain/Loss",
              groupId: null,
              equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
            },
            ...[
              ["opening", EquityAccountSubtype.OPENING_BALANCES],
              ["income", EquityAccountSubtype.INCOME],
              ["expense", EquityAccountSubtype.EXPENSE],
            ].map(([id, equityAccountSubtype]) => ({
              id,
              name: id,
              groupId: null,
              equityAccountSubtype,
            })),
          ]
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
    tx.booking.groupBy.mockImplementation(async ({ by }) =>
      by.includes("transactionId")
        ? []
        : [{ accountId: "usd", _sum: { value: "12.3456789123456789" } }],
    );
    tx.transaction.findMany.mockResolvedValue([]);
    tx.booking.findMany.mockImplementation(async ({ where }) => {
      if (where.transactionId)
        return [
          {
            transactionId: "explicit",
            accountId: "usd",
            account: { name: "USD Cash" },
          },
        ];
      if (where.date.gte)
        return [
          {
            id: "gain-booking",
            accountId: "gain-loss",
            transactionId: "explicit",
            date: new Date("2026-02-10T00:00:00Z"),
            value: "1",
            unit: Unit.CURRENCY,
            currency: "CHF",
            cryptocurrency: null,
            symbol: null,
            tradeCurrency: null,
          },
        ];
      return [];
    });
  });

  it("uses one read-only repeatable-read client for metadata, balances and every nested query", async () => {
    const snapshot = await loadPeriodBaseDataSnapshot({
      accountBookId: "book",
      period: "2026-02",
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: "RepeatableRead",
      timeout: 30_000,
    });
    expect(tx.$executeRaw.mock.calls[0][0].join("")).toBe(
      "SET TRANSACTION READ ONLY",
    );
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.accountBook.findUniqueOrThrow.mock.invocationCallOrder[0],
    );
    expect(tx.accountBook.findUniqueOrThrow).toHaveBeenCalledWith(
      expect.objectContaining({
        select: {
          classificationSchemes: {
            where: { id: "assetClass" },
            select: {
              nodes: {
                orderBy: [
                  { parentId: { sort: "asc", nulls: "first" } },
                  { sortOrder: "asc" },
                  { id: "asc" },
                ],
                select: {
                  id: true,
                  name: true,
                  usesDefaultName: true,
                  parentId: true,
                  sortOrder: true,
                },
              },
            },
          },
          referenceCurrency: true,
          startDate: true,
          periodCacheRevision: true,
        },
      }),
    );
    expect(snapshot.revision).toBe("snapshot-revision");
    expect(snapshot.data.endOfPeriodRawBalances[0].rawBalance.toString()).toBe(
      "12.3456789123456789",
    );
    expect(snapshot.data.explicitCounterparts).toEqual([
      { transactionId: "explicit", accountId: "usd", accountName: "USD Cash" },
    ]);
    expect(tx.transaction.findMany).toHaveBeenCalledTimes(3);
    expect(tx.booking.findMany).toHaveBeenCalledTimes(2);
    expect(tx.booking.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ["transactionId"],
        where: { accountBookId: "book" },
        having: {
          OR: [
            {
              date: {
                _min: { lt: new Date("2026-03-01") },
                _max: { gte: new Date("2026-03-01") },
              },
            },
          ],
        },
      }),
    );
    for (const model of [
      prisma.accountBook,
      prisma.accountGroup,
      prisma.account,
      prisma.booking,
      prisma.transaction,
    ]) {
      for (const read of Object.values(model))
        expect(read).not.toHaveBeenCalled();
    }
  });

  it("partitions complete transactions by cash leg, holding leg and completion date", async () => {
    tx.$queryRaw.mockResolvedValue([
      { accountId: "usd", bucket: 0, balance: "1.23" },
      { accountId: "usd", bucket: 1, balance: "4.56" },
    ]);
    const leg = (accountId: string, date: string) => ({
      accountId,
      date: new Date(date),
      id: accountId,
      value: "1",
      unit: Unit.CURRENCY,
      currency: "USD",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
      account: {
        id: accountId,
        name: accountId,
        type: accountId === "usd" ? AccountType.BALANCE : AccountType.EQUITY,
        isCashAccount: accountId === "usd",
      },
    });
    const jan = "2026-01-31T23:59:59.999Z";
    const feb = "2026-02-01T00:00:00Z";
    const rows = [
      { id: "cash-first", bookings: [leg("usd", jan), leg("income", feb)] },
      { id: "cash-last", bookings: [leg("expense", jan), leg("usd", feb)] },
      { id: "settled", bookings: [leg("usd", jan), leg("income", jan)] },
    ];
    tx.transaction.findMany.mockResolvedValue(rows);
    tx.booking.groupBy.mockResolvedValue([
      {
        transactionId: "cash-first",
        _min: { date: new Date(jan) },
        _max: { date: new Date(feb) },
      },
      {
        transactionId: "cash-last",
        _min: { date: new Date(jan) },
        _max: { date: new Date(feb) },
      },
    ]);
    tx.booking.findMany.mockResolvedValueOnce([]);
    const [a, b] = await loadPeriodBaseDataSnapshots({
      accountBookId: "book",
      periods: ["2026-01", "2026-02"],
    });
    expect(tx.transaction.findMany).toHaveBeenCalledTimes(3);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.booking.groupBy).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        by: ["transactionId"],
        where: { accountBookId: "book" },
      }),
    );
    expect(tx.booking.findMany.mock.calls[0][0].where).toMatchObject({
      transactionId: { in: ["cash-first", "cash-last"] },
      date: { lt: new Date(feb) },
    });
    expect(a.data.initialHoldingBalances[0].rawBalance.toString()).toBe("1.23");
    expect(b.data.initialHoldingBalances).toEqual(
      a.data.endOfPeriodRawBalances,
    );
    expect(a.data.cashFlowTransactions.map((t) => t.id)).toEqual([
      "cash-first",
      "settled",
    ]);
    expect(b.data.cashFlowTransactions.map((t) => t.id)).toEqual(["cash-last"]);
    expect(a.data.holdingTransactions.map((t) => t.id)).toEqual(["settled"]);
    expect(b.data.holdingTransactions.map((t) => t.id)).toEqual(["cash-last"]);
    expect(a.data.executionResidualTransactions.map((t) => t.id)).toEqual([
      "settled",
    ]);
    expect(b.data.executionResidualTransactions.map((t) => t.id)).toEqual([
      "cash-first",
      "cash-last",
    ]);
    expect(b.data.executionResidualTransactions[0].bookings).toHaveLength(2);
    expect(a.data.explicitCounterparts).toEqual([]);
    expect(b.data.explicitCounterparts[0].transactionId).toBe("explicit");
  });

  it("pages all crossing spans for both cutoffs without reverting to a relation filter", async () => {
    tx.$queryRaw.mockResolvedValue([]);
    const spans = Array.from({ length: 1000 }, (_, i) => ({
      transactionId: String(i).padStart(4, "0"),
      _min: { date: new Date("2025-12-31") },
      _max: { date: new Date("2026-03-01") },
    }));
    // A leg on February 1 ends one crossing and starts another. Even on
    // the second page the two cutoffs must select different transactions.
    const boundary = new Date("2026-02-01");
    tx.booking.groupBy.mockResolvedValueOnce(spans).mockResolvedValueOnce([
      {
        transactionId: "1000",
        _min: { date: new Date("2026-01-31") },
        _max: { date: boundary },
      },
      {
        transactionId: "1001",
        _min: { date: boundary },
        _max: { date: new Date("2026-03-01") },
      },
    ]);
    tx.booking.findMany.mockResolvedValue([]);
    await loadPeriodBaseDataSnapshots({
      accountBookId: "book",
      periods: ["2026-01", "2026-02"],
    });
    expect(tx.booking.groupBy.mock.calls[0][0].take).toBe(1000);
    expect(tx.booking.groupBy.mock.calls[1][0].where).toEqual({
      accountBookId: "book",
      transactionId: { gt: "0999" },
    });
    for (const [index, end] of ["2026-02-01", "2026-03-01"].entries()) {
      const { where } = tx.booking.findMany.mock.calls[index][0];
      expect(where).not.toHaveProperty("transaction");
      expect(where.transactionId.in).toEqual(
        spans.map((row) => row.transactionId),
      );
      expect(tx.booking.findMany.mock.calls[index + 2][0].where).toMatchObject({
        accountBookId: "book",
        date: { lt: new Date(end) },
        transactionId: { in: [index === 0 ? "1000" : "1001"] },
      });
      expect(where).toMatchObject({
        accountBookId: "book",
        date: { lt: new Date(end) },
      });
    }
  });

  it("rejects a failed later span page without returning partial standalone clearing", async () => {
    const failure = new Error("lost snapshot");
    tx.booking.groupBy
      .mockResolvedValueOnce(
        Array.from({ length: 1000 }, (_, i) => ({
          transactionId: String(i),
          _min: { date: new Date("2025-12-31") },
          _max: { date: new Date("2026-01-01") },
        })),
      )
      .mockRejectedValueOnce(failure);
    tx.booking.findMany.mockResolvedValueOnce([
      {
        id: "posted",
        transactionId: "1",
        date: new Date("2025-12-31"),
        value: "10",
        unit: Unit.CURRENCY,
        currency: "CHF",
      },
    ]);
    await expect(
      loadTransferClearingUnitBuckets({
        accountBookId: "book",
        referenceCurrency: "CHF",
        periodEndExclusive: new Date("2026-01-01"),
      }),
    ).rejects.toBe(failure);
    expect(prisma.$transaction).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function),
      { isolationLevel: "RepeatableRead", timeout: 30000 },
    );
    expect(tx.$executeRaw.mock.calls[0][0].join("")).toBe(
      "SET TRANSACTION READ ONLY",
    );
    expect(tx.booking.findMany).toHaveBeenCalledOnce();
    expect(prisma.booking.findMany).not.toHaveBeenCalled();
  });

  it("keeps the uncached facade's payload free of snapshot metadata", async () => {
    const data = await loadPeriodBaseDataUncached({
      accountBookId: "book",
      period: "2026-02",
    });
    expect(data.referenceCurrency).toBe("CHF");
    expect(data).not.toHaveProperty("revision");
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("resolves transaction subtype filters from snapshot metadata and keeps opening balances out of equity period bookings", async () => {
    await loadPeriodBaseDataSnapshot({
      accountBookId: "book",
      period: "2026-02",
    });
    expect(tx.account.findMany).toHaveBeenCalledTimes(2);
    const transactionQueries = tx.transaction.findMany.mock.calls.map(
      ([query]) => query,
    );
    for (const query of transactionQueries) {
      expect(query.where.AND).toContainEqual({
        bookings: {
          none: { accountId: { in: expect.arrayContaining(["opening"]) } },
        },
      });
      expect(JSON.stringify(query.where)).not.toContain('"account":');
    }
    const residualQuery = transactionQueries.find((query) =>
      query.where.AND.some(
        (filter: { bookings?: { some?: { accountId?: { in: string[] } } } }) =>
          filter.bookings?.some?.accountId?.in.includes("expense"),
      ),
    );
    expect(residualQuery.where.AND).toContainEqual({
      bookings: { none: { accountId: { in: ["gain-loss", "opening"] } } },
    });
    expect(tx.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          accountId: { in: ["gain-loss", "income", "expense"] },
        }),
      }),
    );
  });

  it("propagates transaction failures without retrying through the global client", async () => {
    const failure = new Error("snapshot timed out");
    prisma.$transaction.mockRejectedValueOnce(failure);
    await expect(
      loadPeriodBaseDataUncached({ accountBookId: "book", period: "2026-02" }),
    ).rejects.toBe(failure);
    expect(prisma.accountBook.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it("cuts off both bookings and closing balances at the comparison date", async () => {
    tx.accountBook.findUniqueOrThrow.mockResolvedValueOnce({
      classificationSchemes: [],
      referenceCurrency: "CHF",
      startDate: new Date("2020-01-01"),
      periodCacheRevision: "snapshot-revision",
    });
    const [{ data }] = await loadPeriodBaseDataSnapshots({
      accountBookId: "book",
      periods: ["2024"],
      comparisonEnd: new Date("2024-06-15"),
      expectedRevision: "snapshot-revision",
    });
    const end = new Date("2024-06-16");
    expect(data.selection).toMatchObject({
      from: new Date("2024-01-01"),
      to: new Date("2024-06-15"),
      queryEndExclusive: end,
    });
    expect(tx.booking.groupBy.mock.calls[0][0].where.date).toEqual({ lt: end });
    expect(
      tx.booking.findMany.mock.calls.some(
        ([query]) => query.where.date?.lt?.getTime() === end.getTime(),
      ),
    ).toBe(true);
  });

  it("counts postings at both multi-year report boundaries in the balance queries", async () => {
    tx.booking.groupBy.mockImplementation(async ({ by, where, _count }) =>
      by.includes("transactionId")
        ? []
        : [
            {
              accountId: "usd",
              _sum: { value: "0" },
              ...(_count && {
                _count: {
                  _all: where.date.lt.getUTCFullYear() === 2026 ? 3 : 5,
                },
              }),
            },
          ],
    );
    const { data } = await loadPeriodBaseDataSnapshot({
      accountBookId: "book",
      period: "5y-2026",
      now: new Date("2027-02-01"),
      includeFlow: true,
    });
    expect(data.endOfPeriodRawBalances[0]?.bookingCount).toBe(5);
    expect(data.flowOpening?.balances[0]?.bookingCount).toBe(3);
    expect(tx.booking.groupBy).toHaveBeenCalledTimes(5);
  });

  it("loads report opening balances at the book start in its first partial month", async () => {
    tx.accountBook.findUniqueOrThrow.mockResolvedValue({
      classificationSchemes: [],
      referenceCurrency: "CHF",
      startDate: new Date("2026-02-12"),
      periodCacheRevision: "revision",
    });
    const { data } = await loadPeriodBaseDataSnapshot({
      accountBookId: "book",
      period: "2026-02",
      includeFlow: true,
    });
    expect(data.flowOpening?.revision).toBe("revision");
    expect(data.flowOpening?.balances[0]?.rawBalance.toString()).toBe(
      "12.3456789123456789",
    );
    expect(tx.booking.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          date: { lt: new Date("2026-02-12") },
        }),
      }),
    );
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
  it("gets transactions spanning the whole interval without repeating in-period cash legs", async () => {
    tx.booking.groupBy.mockImplementation(async ({ by }) =>
      by.includes("transactionId")
        ? [
            {
              transactionId: "spanning",
              _min: { date: new Date("2026-01-15") },
              _max: { date: new Date("2026-03-01") },
            },
          ]
        : [],
    );
    tx.booking.findMany.mockImplementation(async ({ where }) =>
      where.date.gte
        ? []
        : [
            {
              id: "leg",
              transactionId: "spanning",
              value: -100,
              date: new Date("2026-01-15"),
              unit: Unit.CURRENCY,
              currency: "CHF",
            },
          ],
    );
    await loadPeriodBaseDataSnapshot({
      accountBookId: "book",
      period: "2026-02",
      includeFlow: true,
    });
    const cash = { accountId: { in: ["usd"] } };
    expect(tx.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          accountBookId: "book",
          AND: expect.arrayContaining([
            {
              bookings: {
                some: { ...cash, date: { lt: new Date("2026-02-01") } },
              },
            },
            {
              bookings: {
                some: { ...cash, date: { gte: new Date("2026-03-01") } },
              },
            },
            {
              bookings: {
                none: {
                  ...cash,
                  date: {
                    gte: new Date("2026-02-01"),
                    lt: new Date("2026-03-01"),
                  },
                },
              },
            },
          ]),
        },
      }),
    );
  });
});
