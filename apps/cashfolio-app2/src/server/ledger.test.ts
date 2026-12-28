import { assetClassSelection } from "./classification-data.server";
import { defaultAssetClassIds } from "../shared/classification/asset-class";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountType, Unit } from "../.prisma-client/enums";
import { toMoney } from "../shared/money";
import { isNotFound, rootRouteId } from "@tanstack/react-router";

const mocks = vi.hoisted(() => ({
  ensureAuthorizedForAccountBookId: vi.fn(),
  convertBookingValueToReference: vi.fn(),
  prisma: {
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    account: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn() },
    accountGroup: { findMany: vi.fn() },
    accountBook: { findUniqueOrThrow: vi.fn() },
    booking: { findMany: vi.fn(), aggregate: vi.fn() },
  },
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (data: unknown) => unknown;
    const chain = {
      validator: (validator: typeof validate) => {
        validate = validator;
        return chain;
      },
      handler:
        (handler: ({ data }: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          handler({ data: validate(data) }),
    };
    return chain;
  },
}));

vi.mock("../prisma.server", () => ({ prisma: mocks.prisma }));
vi.mock("../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: mocks.ensureAuthorizedForAccountBookId,
}));
vi.mock("./valuation/reference-conversion.server", () => ({
  convertBookingValueToReference: mocks.convertBookingValueToReference,
}));

import { getLedgerData, getAccountForLedger } from "./ledger";

describe("ledger account classification", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each([null, defaultAssetClassIds.OTHER_ASSETS])(
    "returns classification %s for the header",
    async (assetClassId) => {
      mocks.prisma.account.findUnique.mockResolvedValue({
        id: "account-1",
        groupId: null,
        classifications: assetClassId ? [{ nodeId: assetClassId }] : [],
      });
      mocks.prisma.accountGroup.findMany.mockResolvedValue([]);
      const account = await getAccountForLedger({
        data: { accountId: "account-1", accountBookId: "book-1" },
      });
      expect(account.assetClassId).toBe(assetClassId);
      expect(mocks.prisma.account.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id_accountBookId: { id: "account-1", accountBookId: "book-1" },
          },
          select: expect.objectContaining({
            classifications: assetClassSelection,
          }),
        }),
      );
      expect(mocks.ensureAuthorizedForAccountBookId).toHaveBeenCalledWith(
        "book-1",
      );
    },
  );
});

describe("getAccountForLedger not-found handling", () => {
  beforeEach(() => vi.resetAllMocks());

  it("throws a root not-found signal for a missing account in the requested book", async () => {
    mocks.prisma.account.findUnique.mockResolvedValue(null);

    const error = await getAccountForLedger({
      data: { accountId: "missing-account", accountBookId: "book-1" },
    }).catch((error: unknown) => error);

    expect(isNotFound(error)).toBe(true);
    expect(error).toMatchObject({ routeId: rootRouteId });
    expect(mocks.prisma.account.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id_accountBookId: {
            id: "missing-account",
            accountBookId: "book-1",
          },
        },
      }),
    );
    expect(mocks.prisma.accountGroup.findMany).not.toHaveBeenCalled();
  });

  it("checks book access before looking up the ledger account", async () => {
    const error = new Error("Access denied");
    mocks.ensureAuthorizedForAccountBookId.mockRejectedValue(error);

    await expect(
      getAccountForLedger({
        data: { accountId: "account-1", accountBookId: "book-1" },
      }),
    ).rejects.toBe(error);
    expect(mocks.prisma.account.findUnique).not.toHaveBeenCalled();
  });

  it("preserves database errors instead of treating them as missing accounts", async () => {
    const error = new Error("Database unavailable");
    mocks.prisma.account.findUnique.mockRejectedValue(error);

    await expect(
      getAccountForLedger({
        data: { accountId: "account-1", accountBookId: "book-1" },
      }),
    ).rejects.toBe(error);
  });
});

describe("getLedgerData reference currency", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.prisma.$transaction.mockImplementation((read) => read(mocks.prisma));
    mocks.prisma.account.findUniqueOrThrow.mockResolvedValue({
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      unit: Unit.CURRENCY,
      currency: "USD",
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
    });
    mocks.prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "chf",
    });
    mocks.prisma.booking.findMany.mockResolvedValue([
      {
        id: "booking-1",
        date: new Date("2026-01-02Z"),
        description: "Deposit",
        value: toMoney(10),
        unit: Unit.CURRENCY,
        currency: "USD",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
        transactionId: "transaction-1",
        transaction: { description: "Deposit", bookings: [] },
      },
    ]);
    mocks.convertBookingValueToReference.mockResolvedValue(toMoney(9));
  });

  it.each([false, undefined])(
    "returns the book currency without booking conversion when includeReferenceValues is %s",
    async (includeReferenceValues) => {
      const data = await getLedgerData({
        data: {
          accountBookId: "book-1",
          accountId: "account-1",
          includeReferenceValues,
        },
      });

      expect(mocks.ensureAuthorizedForAccountBookId).toHaveBeenCalledWith(
        "book-1",
      );
      expect(mocks.prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: "book-1" },
        select: { referenceCurrency: true, startDate: true },
      });
      expect(data.referenceCurrency).toBe("CHF");
      expect(data.rows).toEqual([
        expect.objectContaining({
          debit: 10,
          referenceDebit: null,
          referenceCredit: null,
        }),
      ]);
      expect(mocks.convertBookingValueToReference).not.toHaveBeenCalled();
    },
  );

  it("omits carry-over when a rolling link ends before the book's first closed month", async ({
    onTestFinished,
  }) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.setSystemTime(new Date("2026-07-20T12:00:00Z"));
    const startDate = new Date("2026-07-15");
    mocks.prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
      startDate,
    });
    mocks.prisma.booking.findMany.mockResolvedValue([]);
    mocks.prisma.booking.aggregate.mockResolvedValue({
      _sum: { value: 25 },
      _count: { _all: 1 },
    });

    const result = await getLedgerData({
      data: {
        accountBookId: "book-1",
        accountId: "account-1",
        period: "12m-2026-06",
      },
    });

    expect(mocks.prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          date: { gte: startDate, lt: new Date("2026-07-01") },
        }),
      }),
    );
    expect(result.rows).toEqual([]);
    expect(result.balanceBeforePeriod).toBe(0);
    expect(result.hasBookingsBeforePeriod).toBe(false);
    expect(mocks.prisma.booking.aggregate).not.toHaveBeenCalled();
  });

  it("keeps the opening balance out of a shortened rolling ledger", async () => {
    const startDate = new Date("2025-03-15");
    mocks.prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
      startDate,
    });
    mocks.prisma.booking.aggregate.mockResolvedValue({
      _sum: { value: 25 },
      _count: { _all: 1 },
    });
    await getLedgerData({
      data: {
        accountBookId: "book-1",
        accountId: "account-1",
        period: "12m-2025-06",
      },
    });
    expect(mocks.prisma.booking.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ date: { lt: startDate } }),
      }),
    );
    expect(mocks.prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          date: { gte: startDate, lt: new Date("2025-07-01") },
        }),
      }),
    );
  });

  it("still converts bookings only when reference values are requested", async () => {
    const data = await getLedgerData({
      data: {
        accountBookId: "book-1",
        accountId: "account-1",
        includeReferenceValues: true,
      },
    });

    expect(data.referenceCurrency).toBe("CHF");
    expect(
      mocks.convertBookingValueToReference,
    ).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ referenceCurrency: "CHF", currency: "USD" }),
    );
    expect(data.rows).toEqual([
      expect.objectContaining({ debit: 10, referenceDebit: 9 }),
    ]);
  });
});
