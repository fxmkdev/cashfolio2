import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Prisma } from "../../.prisma-client/client";
import {
  cleanupTransactionMutation,
  createAssetAccount,
  createCounterEquityAccount,
  createTransactionInput,
  createTransactions,
  deleteTransaction,
  editVersion,
  persistedTransaction,
  ensureAuthorizedForAccountBookId,
  ensureSameOriginRequestFromServerContext,
  invalidatePeriodBaseDataCacheForAccountBook,
  prisma,
  resetTransactionMutation,
  updateTransaction,
} from "./transactions-mutations.test-support";

describe("transactions mutations", () => {
  beforeEach(resetTransactionMutation);
  afterEach(cleanupTransactionMutation);

  it.each(["account", "startDate"])(
    "revalidates a statement against the new %s after a rolled-back conflict",
    async (change) => {
      const { accountBookId, ...row } = createTransactionInput();
      const asset = createAssetAccount("asset-1");
      const counter = createCounterEquityAccount();
      prisma.account.findMany
        .mockResolvedValueOnce([asset, counter])
        .mockResolvedValueOnce([
          change === "account" ? { ...asset, currency: "EUR" } : asset,
          counter,
        ]);
      if (change === "startDate") {
        prisma.accountBook.findUniqueOrThrow
          .mockResolvedValueOnce({
            startDate: new Date("2026-01-01T00:00:00Z"),
          })
          .mockResolvedValueOnce({
            startDate: new Date("2026-01-13T00:00:00Z"),
          });
      }
      prisma.transaction.create.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("deadlock", {
          code: "P2034",
          clientVersion: "test",
        }),
      );

      await expect(
        createTransactions({
          data: { accountBookId, transactions: [row, row] },
        }),
      ).rejects.toStrictEqual(
        change === "account"
          ? { code: "statementRejected", reason: "unitMismatch" }
          : {
              code: "statementRejected",
              reason: "earlyDate",
              date: "2026-01-13",
            },
      );
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
      expect(prisma.account.findMany).toHaveBeenCalledTimes(2);
      expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledTimes(2);
      expect(prisma.transaction.create).toHaveBeenCalledTimes(2);
      expect(
        invalidatePeriodBaseDataCacheForAccountBook,
      ).not.toHaveBeenCalled();
    },
  );

  it("recreates transaction edit queries after a deadlock and cleans up only after commit", async () => {
    prisma.transaction.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("deadlock", {
        code: "P2034",
        clientVersion: "test",
      }),
    );
    await updateTransaction({
      data: {
        ...createTransactionInput(),
        transactionId: "tx-regular",
        version: editVersion,
      },
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    const first = prisma.$transaction.mock.calls[0]![0];
    const second = prisma.$transaction.mock.calls[1]![0];
    expect(second).not.toBe(first);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.booking.deleteMany).toHaveBeenCalledTimes(2);
    expect(prisma.transaction.update).toHaveBeenCalledTimes(2);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledOnce();
    expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledOnce();
    expect(
      invalidatePeriodBaseDataCacheForAccountBook,
    ).toHaveBeenCalledExactlyOnceWith("book-1");
  });

  it("checks the original edit version again after reacquiring the lock", async () => {
    prisma.transaction.findUnique
      .mockResolvedValueOnce(persistedTransaction)
      .mockResolvedValueOnce({
        ...persistedTransaction,
        description: "Intervening edit",
      });
    prisma.transaction.update.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("deadlock", {
        code: "P2034",
        clientVersion: "test",
      }),
    );

    await expect(
      updateTransaction({
        data: {
          ...createTransactionInput(),
          transactionId: "tx-regular",
          version: editVersion,
        },
      }),
    ).rejects.toStrictEqual({
      code: "transactionValidation",
      issues: [{ reason: "staleEdit" }],
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.transaction.findUnique).toHaveBeenCalledTimes(2);
    expect(prisma.booking.deleteMany).toHaveBeenCalledOnce();
    expect(prisma.transaction.update).toHaveBeenCalledOnce();
    expect(invalidatePeriodBaseDataCacheForAccountBook).not.toHaveBeenCalled();
  });

  it("does not retry a commit when post-commit cleanup fails", async () => {
    const error = new Prisma.PrismaClientKnownRequestError("cleanup failure", {
      code: "P2034",
      clientVersion: "test",
    });
    invalidatePeriodBaseDataCacheForAccountBook.mockRejectedValueOnce(error);
    await expect(
      deleteTransaction({
        data: { accountBookId: "book-1", transactionId: "tx-1" },
      }),
    ).rejects.toBe(error);
    expect(prisma.transaction.delete).toHaveBeenCalledOnce();
    expect(invalidatePeriodBaseDataCacheForAccountBook).toHaveBeenCalledOnce();
  });
});
