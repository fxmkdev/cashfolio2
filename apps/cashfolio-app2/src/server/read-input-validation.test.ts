import { toMoney } from "../shared/money";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  it,
  vi,
} from "vitest";
import type { FundDetailQuery } from "../shared/reporting/flow-of-funds";
import { RESOURCE_LIMITS } from "../shared/resources/resource-limits";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), query: vi.fn() }));
vi.mock("../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: mocks.authorize,
}));
vi.mock("../prisma.server", () => ({
  prisma: {
    accountBook: { findUniqueOrThrow: mocks.query },
    account: {
      findMany: mocks.query,
      findUnique: mocks.query,
      findFirst: mocks.query,
    },
    accountGroup: { findMany: mocks.query },
    transaction: { findUnique: mocks.query },
    $transaction: (read: (tx: unknown) => unknown) =>
      read({ transaction: { findUnique: mocks.query } }),
  },
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate: (data: unknown) => unknown;
    const chain = {
      validator: (reader: typeof validate) => {
        validate = reader;
        return chain;
      },
      handler:
        (handler: (args: { data: unknown }) => unknown) =>
        ({ data }: { data: unknown }) =>
          Promise.resolve().then(() => handler({ data: validate(data) })),
    };
    return chain;
  },
}));

import {
  getAccounts,
  getAccountNavigationGroups,
  getAccountGroups,
  getExistingNodes,
  getActiveAccountBookUnitUsage,
  getAccountTreeData,
  getAccountsPageData,
  getAccountReferenceBalances,
  getLedgerAccountActionData,
  getGainLossEquityAccountId,
} from "./accounts/accounts-queries";
import {
  getAccountForLedger,
  getLedgerData,
  getLedgerPageData,
  getLedgerPeriodBounds,
  getLedgerAccountPersistedBalance,
} from "./ledger";
import { getTransaction } from "./transactions/transactions-queries";
import {
  getTransactionsData,
  readTransactionsDataInput,
} from "./transactions-data";
import {
  getBreakdownAverages,
  getBreakdownComparisons,
  getFundTransactions,
  getPeriodOverview,
} from "./period";
import { getPeriodHistory } from "./period/history/period-history";
import { validateHistoryInput } from "./period/history/period-history-input";
import { getPeriodEndNetWorth } from "./period/net-worth/period-end-net-worth";
import { getOpeningBalanceNetWorthForPeriod } from "./period/net-worth/period-opening-balance-net-worth";
import {
  getPeriodGainLossReconciliation,
  getPeriodGainLossReconciliationPageData,
} from "./period/reconciliation/period-gain-loss-reconciliation";
import {
  readFundDetailInput,
  readGainLossReconciliationInput,
  readPeriodInput,
  readPeriodOverviewInput,
} from "./period/period-input-validation";
import { toVirtualTransferClearingAccountId } from "./period/reconciliation/period-gain-loss-reconciliation-shared";
import {
  getAccountGainLoss,
  getAccountGainLossSummaries,
  getAccountRecordedGainLossEligibility,
} from "./account-gain-loss";
import {
  readAccountTreeInput,
  readAccountSelectorsInput,
} from "./accounts/queries/input";
import {
  readLedgerInput,
  readLedgerPeriodBoundsInput,
} from "./ledger-input-validation";
import {
  readAccountBookInput,
  readTransactionInput,
} from "./read-input-validation";

const fund = {
  accountBookId: "book",
  accountId: "account",
  revision: "revision",
  period: "2026-01",
  scope: "all",
  kind: "clearing",
  page: 0,
};

const bookReads = {
  getAccountNavigationGroups,
  getTransactionsData,
  getPeriodOverview,
  getBreakdownAverages,
  getBreakdownComparisons,
  getFundTransactions,
  getPeriodHistory,
  getPeriodEndNetWorth,
  getOpeningBalanceNetWorthForPeriod,
  getPeriodGainLossReconciliation,
  getPeriodGainLossReconciliationPageData,
};

it("requires book IDs and endpoint-specific fields from typed callers", () => {
  type BookRead = (typeof bookReads)[keyof typeof bookReads];
  expectTypeOf<Parameters<BookRead>[0]>().toExtend<{
    data: { accountBookId: string };
  }>();
  expectTypeOf<Parameters<typeof getFundTransactions>[0]>().toExtend<{
    data: FundDetailQuery;
  }>();
  expectTypeOf<Parameters<typeof getPeriodHistory>[0]>().toExtend<{
    data: { granularity: unknown };
  }>();
  expectTypeOf<
    Parameters<
      | typeof getPeriodGainLossReconciliation
      | typeof getPeriodGainLossReconciliationPageData
    >[0]
  >().toExtend<{ data: { accountId: string } }>();
});

beforeEach(() => vi.clearAllMocks());

describe("read endpoint boundaries", () => {
  const endpoints = {
    ...bookReads,
    getAccounts,
    getAccountGroups,
    getExistingNodes,
    getActiveAccountBookUnitUsage,
    getAccountTreeData,
    getAccountsPageData,
    getAccountReferenceBalances,
    getLedgerAccountActionData,
    getGainLossEquityAccountId,
    getAccountForLedger,
    getLedgerData,
    getLedgerPageData,
    getLedgerPeriodBounds,
    getLedgerAccountPersistedBalance,
    getTransaction,
    getAccountGainLoss,
    getAccountGainLossSummaries,
    getAccountRecordedGainLossEligibility,
  };
  it.each(Object.entries(endpoints))(
    "%s rejects malformed input before authorization or queries",
    async (_name, endpoint) => {
      for (const data of [
        undefined,
        null,
        [],
        1,
        "book",
        {},
        ...[undefined, " ", 12, "a".repeat(RESOURCE_LIMITS.identifier + 1)].map(
          (accountBookId) => ({ ...fund, granularity: "month", accountBookId }),
        ),
      ]) {
        // Raw requests can bypass the TypeScript caller contract.
        await expect(endpoint({ data: data as never })).rejects.toThrow();
      }
      expect(mocks.authorize).not.toHaveBeenCalled();
      expect(mocks.query).not.toHaveBeenCalled();
    },
  );
});

describe("report read boundaries", () => {
  it.each([
    getFundTransactions,
    getPeriodGainLossReconciliation,
    getPeriodGainLossReconciliationPageData,
  ])(
    "rejects malformed report account IDs before authorization (case %#)",
    async (endpoint) => {
      const tooLong = "A".repeat(RESOURCE_LIMITS.unitCode + 1);
      for (const accountId of [
        undefined,
        " ",
        1,
        "a".repeat(RESOURCE_LIMITS.identifier + 1),
        ...[
          "",
          "other:ABC",
          "crypto: ",
          "currency:USD:extra",
          "security:ABC",
          "security::USD",
          "security:ABC:",
          "currency",
          `currency:${tooLong}`,
          `security:${tooLong}:USD`,
          `security:ABC:${tooLong}`,
        ].map(toVirtualTransferClearingAccountId),
      ]) {
        await expect(
          endpoint({ data: { ...fund, accountId } as never }),
        ).rejects.toThrow();
      }
      expect(mocks.authorize).not.toHaveBeenCalled();
      expect(mocks.query).not.toHaveBeenCalled();
    },
  );

  it.each([
    { period: "invalid" },
    { period: undefined },
    { revision: " " },
    { scope: "cash", accountId: "cash-transit:" },
    { scope: "cash", accountId: "cash-transit: " },
    {
      scope: "cash",
      accountId: "cash-transit:" + "A".repeat(RESOURCE_LIMITS.unitCode + 1),
    },
    { scope: "other" },
    { kind: "other" },
    { direction: "inflows" },
    { page: 1.5 },
    { page: Number.MAX_SAFE_INTEGER + 1 },
  ])(
    "rejects invalid Flow of Funds fields %j before authorization",
    async (fields) => {
      await expect(
        getFundTransactions({ data: { ...fund, ...fields } as never }),
      ).rejects.toThrow();
      expect(mocks.authorize).not.toHaveBeenCalled();
      expect(mocks.query).not.toHaveBeenCalled();
    },
  );
});

describe("account and transaction read boundaries", () => {
  it.each([
    { type: "ASSET" },
    { accountState: "deleted" },
    { equityAccountSubtype: "OTHER" },
    { includeReferenceBalances: "true" },
    { includeActionAvailability: 1 },
  ])(
    "rejects invalid account scopes %j before authorization",
    async (fields) => {
      await expect(
        getAccountTreeData({ data: { accountBookId: "book", ...fields } }),
      ).rejects.toThrow();
      expect(mocks.authorize).not.toHaveBeenCalled();
      expect(mocks.query).not.toHaveBeenCalled();
    },
  );

  it.each([
    "9007199254740993",
    "9".repeat(35) + "." + "9".repeat(30),
    "0." + "0".repeat(29) + "1",
  ])("loads exact decimal text for editing and copying %s", async (amount) => {
    mocks.query.mockResolvedValueOnce({
      id: "tx",
      accountBookId: "book",
      createdAt: new Date("2026-01-01Z"),
      updatedAt: new Date("2026-01-02Z"),
      description: "Transfer",
      bookings: [amount, `-${amount}`].map((value, index) => ({
        id: `booking-${index}`,
        sortOrder: index,
        date: new Date("2026-01-01T00:00:00.000Z"),
        accountId: `asset-${index}`,
        description: "",
        unit: "SECURITY",
        symbol: "AAPL",
        tradeCurrency: index === 0 ? "USD" : "EUR",
        value: toMoney(value),
      })),
    });
    const result = await getTransaction({
      data: { accountBookId: "book", transactionId: "tx" },
    });
    expect(result.version).toMatch(/^[0-9a-f]{64}$/);
    expect(result.bookings).toMatchObject([
      { debit: amount, credit: undefined, tradeCurrency: "USD" },
      { credit: amount, debit: undefined, tradeCurrency: "EUR" },
    ]);
  });

  it("preserves omitted options and strips unknown fields", () => {
    expect(
      readAccountTreeInput({ accountBookId: "book", unexpected: true }),
    ).toEqual({
      accountBookId: "book",
      type: undefined,
      equityAccountSubtype: undefined,
      accountState: undefined,
      includeReferenceBalances: undefined,
      includeActionAvailability: undefined,
    });
    expect(() =>
      readAccountSelectorsInput({ accountBookId: "book", accountState: "all" }),
    ).toThrow();
    expect(() =>
      readTransactionInput({ accountBookId: "book", transactionId: " " }),
    ).toThrow();
    expect(() =>
      readLedgerPeriodBoundsInput({ accountBookId: "book", accountId: 1 }),
    ).toThrow();
  });

  it("rejects invalid ledger page accounts and periods before checking access", async () => {
    for (const invalid of [
      { accountId: " " },
      { accountId: "x".repeat(RESOURCE_LIMITS.identifier + 1) },
      { period: "x".repeat(RESOURCE_LIMITS.unitCode + 1) },
      { period: "2026-13" },
      { period: 42 },
    ]) {
      await expect(
        getLedgerPageData({ data: { ...fund, ...invalid } as never }),
      ).rejects.toThrow();
    }
    expect(mocks.authorize).not.toHaveBeenCalled();
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it("preserves ledger boolean transport values and optional hint fallback", () => {
    const base = { accountBookId: "book", accountId: "account" };
    for (const value of [true, "true", false, "false", undefined]) {
      expect(
        readLedgerInput({ ...base, includeReferenceValues: value })
          .includeReferenceValues,
      ).toBe(value === true || value === "true");
    }
    expect(
      readLedgerInput({ ...base, accountType: "unknown" }).accountContext,
    ).toBeNull();
    expect(() =>
      readLedgerInput({ ...base, includeFirstBookingDate: 1 }),
    ).toThrow();
  });
});

describe("read request compatibility", () => {
  afterEach(() => vi.useRealTimers());

  it.each([undefined, null, "invalid"])(
    "preserves period defaults for %j",
    (period) => {
      vi.setSystemTime(new Date("2026-03-01T00:01:00Z"));
      const data = {
        accountBookId: "book",
        accountId: "account",
        period,
        unexpected: true,
      };
      const book = { accountBookId: "book" };
      const report = { ...book, period: "last-month" };
      expect(readAccountBookInput(data)).toEqual(book);
      expect(readTransactionsDataInput(data)).toEqual({
        ...book,
        period: expect.objectContaining({ value: "2026-03" }),
      });
      expect(readPeriodInput(data)).toEqual(report);
      expect(readPeriodOverviewInput(data)).toEqual({
        ...report,
        locale: "en-US",
      });
      expect(readGainLossReconciliationInput(data)).toEqual({
        ...report,
        accountId: "account",
        locale: "en-US",
      });
    },
  );

  it("accepts breakdowns only for embedded Income or Expenses timelines", () => {
    const query = {
      accountBookId: "book",
      granularity: "month",
      includeValuation: true,
      scopedMetric: "income",
      breakdown: true,
    };
    expect(validateHistoryInput(query).breakdown).toBe(true);
    expect(
      validateHistoryInput({ ...query, incomeScope: "group:jobs" }).incomeScope,
    ).toBe("group:jobs");
    for (const patch of [
      { scopedMetric: "cashFlow" },
      { breakdown: "yes" },
      { incomeScope: "account:salary" },
      { incomeScope: "group:" },
      { scopedMetric: "expenses", expenseScope: "asset-class:travel" },
      { includeValuation: undefined },
      { comparisonPeriod: "2025-01", pageSize: 1 },
    ]) {
      expect(() => validateHistoryInput({ ...query, ...patch })).toThrow(
        "Invalid History breakdown",
      );
    }
  });

  it("preserves History defaults and discards undeclared fields", () => {
    const input = validateHistoryInput({
      accountBookId: "book",
      granularity: "month",
      unexpected: true,
    });
    expect(input).toMatchObject({
      pageSize: 12,
      netWorthScope: "total",
      locale: "en-US",
    });
    expect(input).not.toHaveProperty("unexpected");
  });

  it("checks the cash-transit currency only for cash clearing", () => {
    const cash = { ...fund, scope: "cash", accountId: "cash-transit:USD" };
    expect(readFundDetailInput(cash)).toEqual(cash);
    const source = { ...cash, kind: "source", accountId: "cash-transit:" };
    expect(readFundDetailInput(source)).toEqual(source);
  });

  it("preserves virtual account links and strips unrelated fields", () => {
    const code = "A".repeat(RESOURCE_LIMITS.unitCode);
    for (const key of [
      "currency:CHF",
      "crypto:BTC",
      "security:EXCHANGE:ABC:USD",
      `security:${code}:${code}`,
    ]) {
      const accountId = toVirtualTransferClearingAccountId(key);
      const data = { ...fund, accountId, locale: "de-CH", unexpected: true };
      expect(readGainLossReconciliationInput(data)).toEqual({
        accountBookId: "book",
        accountId,
        period: fund.period,
        locale: "de-CH",
      });
      expect(readFundDetailInput(data)).toEqual({ ...fund, accountId });
    }
  });
});
