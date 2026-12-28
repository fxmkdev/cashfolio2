import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountType, Unit } from "../../../.prisma-client/enums";

const createServerFn = vi.hoisted(() =>
  vi.fn(() => {
    let validate: ((data: unknown) => unknown) | undefined;
    const chain = {
      validator: vi.fn((validator: (data: unknown) => unknown) => {
        validate = validator;
        return chain;
      }),
      handler: vi.fn((handler: ({ data }: { data: unknown }) => unknown) => {
        return async ({ data }: { data: unknown }) => {
          const validatedData = validate ? validate(data) : data;
          return handler({ data: validatedData });
        };
      }),
    };
    return chain;
  }),
);

const ensureAuthorizedForAccountBookId = vi.hoisted(() => vi.fn());
const getCurrencyExchangeRate = vi.hoisted(() => vi.fn());
const getCryptocurrencyToCurrencyExchangeRate = vi.hoisted(() => vi.fn());
const getSecurityToCurrencyExchangeRate = vi.hoisted(() => vi.fn());

const prisma = vi.hoisted(() => ({
  account: {
    findMany: vi.fn(),
  },
  booking: {
    groupBy: vi.fn(),
  },
  accountBook: {
    findUniqueOrThrow: vi.fn(),
  },
}));

vi.mock("../../../prisma.server", () => ({
  prisma,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn,
}));

vi.mock("../../../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId,
}));

vi.mock("../../valuation/rate-lookups.server", () => ({
  getCurrencyExchangeRate,
  getCryptocurrencyToCurrencyExchangeRate,
  getSecurityToCurrencyExchangeRate,
}));

import { getAccountReferenceBalances } from "../accounts-queries";

describe("getAccountReferenceBalances", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-02-10T12:00:00.000Z"));
    vi.clearAllMocks();

    prisma.account.findMany.mockResolvedValue([]);
    prisma.booking.groupBy.mockResolvedValue([]);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
    });

    getCurrencyExchangeRate.mockResolvedValue(1);
    getCryptocurrencyToCurrencyExchangeRate.mockResolvedValue(null);
    getSecurityToCurrencyExchangeRate.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("filters accounts by selected tab and mode", async () => {
    await getAccountReferenceBalances({
      data: {
        accountBookId: "book-1",
        accountState: "inactive",
        type: AccountType.BALANCE,
      },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(prisma.account.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          accountBookId: "book-1",
          isActive: false,
          type: AccountType.BALANCE,
        },
      }),
    );
  });

  it("hydrates both active and archived accounts in unified scope", async () => {
    await getAccountReferenceBalances({
      data: {
        accountBookId: "book-1",
        accountState: "all",
        type: AccountType.BALANCE,
      },
    });
    expect(prisma.account.findMany.mock.calls[0]![0].where).toEqual({
      accountBookId: "book-1",
      type: AccountType.BALANCE,
    });
  });

  it.each([-5, 0, 5])(
    "returns signed reference balances for liability value %s and preserves missing conversions",
    async (liabilityValue) => {
      prisma.account.findMany.mockResolvedValue([
        {
          id: "asset-chf",
          type: AccountType.BALANCE,
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        },
        {
          id: "liability-usd",
          type: AccountType.BALANCE,
          unit: Unit.CURRENCY,
          currency: "USD",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
        },
        {
          id: "asset-security",
          type: AccountType.BALANCE,
          unit: Unit.SECURITY,
          currency: null,
          cryptocurrency: null,
          symbol: "AAPL",
          tradeCurrency: "USD",
        },
      ]);
      prisma.booking.groupBy.mockResolvedValue([
        { accountId: "asset-chf", _sum: { value: 10 } },
        { accountId: "liability-usd", _sum: { value: liabilityValue } },
        { accountId: "asset-security", _sum: { value: 3 } },
      ]);
      prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
        referenceCurrency: "CHF",
      });

      getCurrencyExchangeRate.mockImplementation(
        async ({ sourceCurrency, targetCurrency }) => {
          if (sourceCurrency === "USD" && targetCurrency === "CHF") return 0.9;
          if (sourceCurrency === "USD" && targetCurrency === "USD") return 1;
          return null;
        },
      );
      getSecurityToCurrencyExchangeRate.mockResolvedValue(null);

      const result = await getAccountReferenceBalances({
        data: {
          accountBookId: "book-2",
          accountState: "active",
        },
      });

      expect(result.referenceCurrency).toBe("CHF");
      expect(result.rows).toEqual([
        { id: "asset-chf", balanceInReferenceCurrency: 10 },
        {
          id: "liability-usd",
          balanceInReferenceCurrency: liabilityValue * 0.9,
        },
        { id: "asset-security", balanceInReferenceCurrency: null },
      ]);
      expect(prisma.booking.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            date: { lt: new Date("2026-02-11T00:00:00.000Z") },
          }),
        }),
      );

      if (liabilityValue === 0) {
        expect(getCurrencyExchangeRate).not.toHaveBeenCalled();
      } else {
        expect(getCurrencyExchangeRate).toHaveBeenCalledWith(
          expect.objectContaining({
            sourceCurrency: "USD",
            targetCurrency: "CHF",
          }),
        );
      }
      expect(getCurrencyExchangeRate).not.toHaveBeenCalledWith(
        expect.objectContaining({
          sourceCurrency: "USD",
          targetCurrency: "USD",
        }),
      );
    },
  );

  it("does not fetch USD->reference FX when no account needs conversion", async () => {
    prisma.account.findMany.mockResolvedValue([
      {
        id: "asset-chf",
        type: AccountType.BALANCE,
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      },
    ]);
    prisma.booking.groupBy.mockResolvedValue([
      { accountId: "asset-chf", _sum: { value: 10 } },
    ]);
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      referenceCurrency: "CHF",
    });

    const result = await getAccountReferenceBalances({
      data: {
        accountBookId: "book-3",
        accountState: "active",
      },
    });

    expect(result.rows).toEqual([
      { id: "asset-chf", balanceInReferenceCurrency: 10 },
    ]);
    expect(getCurrencyExchangeRate).not.toHaveBeenCalled();
  });
});
