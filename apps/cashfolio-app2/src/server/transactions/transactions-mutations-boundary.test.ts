import { beforeEach, describe, expect, it } from "vitest";
import {
  BASE_DATE,
  createSimpleInput,
  createTransactionInput,
  createSimpleTransaction,
  createTransaction,
  createTransactions,
  deleteTransaction,
  ensureAuthorizedForAccountBookId,
  ensureSameOriginRequestFromServerContext,
  invalidatePeriodBaseDataCacheForAccountBook,
  prisma,
  rebookBooking,
  resetTransactionBoundary,
  updateTransaction,
} from "./transactions-mutations.test-support";

describe("transaction mutation boundary validation", () => {
  beforeEach(resetTransactionBoundary);

  it.each([
    undefined,
    null,
    3,
    "",
    "a".repeat(63),
    "g".repeat(64),
    "a".repeat(65),
  ])(
    "rejects an absent or invalid edit version before authorization (%j)",
    async (version) => {
      await expect(
        updateTransaction({
          data: { ...createTransactionInput(), transactionId: "tx", version },
        }),
      ).rejects.toEqual({
        code: "transactionValidation",
        issues: [{ reason: "staleEdit" }],
      });
      expect(ensureAuthorizedForAccountBookId).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it("rejects oversized imports before authorization or transaction creation", async () => {
    await expect(
      createTransactions({
        data: {
          accountBookId: "book-1",
          transactions: Array(1001).fill(null),
        } as never,
      }),
    ).rejects.toEqual({ code: "importLimit", limit: "transactions" });
    expect(ensureAuthorizedForAccountBookId).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.transaction.create).not.toHaveBeenCalled();
  });

  it("rejects legacy numeric amounts even in the last import row before starting a write", async () => {
    const valid = createTransactionInput();
    const legacy = {
      ...valid,
      bookings: valid.bookings.map((b, index) =>
        index === 1 ? { ...b, value: -50 } : b,
      ),
    };
    await expect(
      createSimpleTransaction({
        data: { ...createSimpleInput(), amount: 120 },
      }),
    ).rejects.toMatchObject({ code: "transactionValidation" });
    await expect(createTransaction({ data: legacy })).rejects.toMatchObject({
      code: "transactionValidation",
    });
    await expect(
      updateTransaction({
        data: { ...legacy, transactionId: "tx", version: "a".repeat(64) },
      }),
    ).rejects.toMatchObject({ code: "transactionValidation" });
    await expect(
      createTransactions({
        data: {
          accountBookId: valid.accountBookId,
          transactions: [valid, legacy],
        },
      }),
    ).rejects.toMatchObject({ code: "statementRejected" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.transaction.create).not.toHaveBeenCalled();
    expect(prisma.booking.deleteMany).not.toHaveBeenCalled();
  });

  it.each([
    [
      createTransaction,
      { accountBookId: "book-1", description: "", bookings: [null] },
    ],
    [
      updateTransaction,
      {
        accountBookId: "book-1",
        transactionId: "tx-1",
        version: "a".repeat(64),
        description: "",
        bookings: [{}],
      },
    ],
    [
      createTransactions,
      {
        accountBookId: "book-1",
        transactions: [{ description: "", bookings: [null] }],
      },
    ],
    [
      createSimpleTransaction,
      {
        accountBookId: "book-1",
        accountId: "a-1",
        counterAccountId: "a-2",
        date: BASE_DATE,
        description: "",
        amount: "10",
        direction: "OTHER",
      },
    ],
    [
      rebookBooking,
      { accountBookId: "book-1", bookingId: "b-1", targetAccountId: [] },
    ],
    [deleteTransaction, { accountBookId: "book-1", transactionId: null }],
  ])(
    "rejects malformed data before authorization, operations, or invalidation (%#)",
    async (mutation, data) => {
      await expect(mutation({ data })).rejects.toThrow();
      expect(ensureAuthorizedForAccountBookId).not.toHaveBeenCalled();
      expect(ensureSameOriginRequestFromServerContext).not.toHaveBeenCalled();
      expect(prisma.account.findMany).not.toHaveBeenCalled();
      expect(prisma.booking.count).not.toHaveBeenCalled();
      expect(prisma.transaction.create).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(
        invalidatePeriodBaseDataCacheForAccountBook,
      ).not.toHaveBeenCalled();
    },
  );
});
