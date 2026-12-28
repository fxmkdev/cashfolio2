import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EquityAccountSubtype } from "../../.prisma-client/enums";
import {
  cleanupTransactionMutation,
  createAssetAccount,
  createCounterEquityAccount,
  createTransactionInput,
  createTransactions,
  invalidatePeriodBaseDataCacheForAccountBook,
  prisma,
  resetTransactionMutation,
} from "./transactions-mutations.test-support";

describe("statement import validation", () => {
  beforeEach(resetTransactionMutation);
  afterEach(cleanupTransactionMutation);

  it.each([1, 1000])(
    "loads distinct accounts and the book start date once for %i transactions",
    async (count) => {
      const { accountBookId, ...row } = createTransactionInput();
      const transactions = Array.from({ length: count }, () => row);
      await createTransactions({ data: { accountBookId, transactions } });

      expect({
        accounts: prisma.account.findMany.mock.calls.length,
        book: prisma.accountBook.findUniqueOrThrow.mock.calls.length,
      }).toEqual({ accounts: 1, book: 1 });
      expect(prisma.account.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { accountBookId, id: { in: ["asset-1", "counter-1"] } },
        }),
      );
      expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: accountBookId },
        select: { startDate: true },
      });
      expect(prisma.transaction.create).toHaveBeenCalledTimes(count);
    },
  );

  it("skips metadata reads, inserts and cache cleanup for an empty batch", async () => {
    await expect(
      createTransactions({
        data: { accountBookId: "book-1", transactions: [] },
      }),
    ).resolves.toEqual([]);
    expect(prisma.account.findMany).not.toHaveBeenCalled();
    expect(prisma.accountBook.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(invalidatePeriodBaseDataCacheForAccountBook).not.toHaveBeenCalled();
  });

  it("checks Gain/Loss pairs per row and includes accounts used only in later rows", async () => {
    const { accountBookId, ...row } = createTransactionInput();
    const { accountBookId: _book, ...second } = createTransactionInput();
    second.bookings[0].accountId = "asset-2";
    prisma.account.findMany.mockResolvedValue([
      createAssetAccount("asset-1"),
      createAssetAccount("asset-2"),
      createCounterEquityAccount(EquityAccountSubtype.GAIN_LOSS),
    ]);
    await createTransactions({
      data: { accountBookId, transactions: [row, second] },
    });
    expect(prisma.account.findMany).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        where: {
          accountBookId,
          id: { in: ["asset-1", "counter-1", "asset-2"] },
        },
      }),
    );
    expect(prisma.transaction.create).toHaveBeenCalledTimes(2);
  });

  it("reports the first invalid Gain/Loss pair before a later missing account", async () => {
    const { accountBookId, ...row } = createTransactionInput();
    const [asset, gainLoss] = row.bookings;
    const split = {
      ...row,
      bookings: [asset, asset, { ...gainLoss, value: "-100" }],
    };
    const missing = {
      ...row,
      bookings: [asset, { ...gainLoss, accountId: "missing" }],
    };
    prisma.account.findMany.mockResolvedValue([
      createAssetAccount("asset-1"),
      createCounterEquityAccount(EquityAccountSubtype.GAIN_LOSS),
    ]);
    await expect(
      createTransactions({
        data: { accountBookId, transactions: [row, split, missing] },
      }),
    ).rejects.toStrictEqual({
      code: "statementRejected",
      reason: "gainLossPair",
    });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it("rejects a missing account in the last row before any inserts", async () => {
    const { accountBookId, ...row } = createTransactionInput();
    const { accountBookId: _book, ...last } = createTransactionInput();
    last.bookings[0].accountId = "other-book-asset";
    const transactions = [...Array.from({ length: 999 }, () => row), last];
    await expect(
      createTransactions({ data: { accountBookId, transactions } }),
    ).rejects.toStrictEqual({ code: "statementRejected", reason: "invalid" });
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(invalidatePeriodBaseDataCacheForAccountBook).not.toHaveBeenCalled();
  });
});
