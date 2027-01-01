import { beforeEach, it, expect, vi } from "vitest";
import { toMoney, type Money } from "../../../shared/money";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import {
  computePeriodHoldingGainLoss,
  convertBookingValueToReferenceDetails,
  createBaseData,
  loadPeriodHistoryPointMetricsWithCacheability as load,
  processPeriodEquityBookingsFromBaseData,
  resetHistoryMetrics,
} from "./period-history-point-metrics.server.test-support";

beforeEach(async () => {
  resetHistoryMetrics();
  const equity = await vi.importActual<
    typeof import("../overview/period-equity-bookings")
  >("../overview/period-equity-bookings");
  processPeriodEquityBookingsFromBaseData.mockImplementation(
    equity.processPeriodEquityBookingsFromBaseData,
  );
  computePeriodHoldingGainLoss.mockResolvedValue({
    realizedGainLoss: toMoney(0),
    unrealizedGainLoss: toMoney(0),
    skippedCount: 0,
  });
  convertBookingValueToReferenceDetails.mockImplementation(
    async ({ value, currency }: { value: Money; currency: string }) =>
      currency === "CHF"
        ? { value, source: "identity" }
        : { value: null, source: "missing" },
  );
});

const moneyFields = {
  unit: Unit.CURRENCY,
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
};
function expense(
  id: string,
  accountId: string,
  value: number,
  currency = "CHF",
) {
  return {
    ...moneyFields,
    id,
    transactionId: id,
    accountId,
    accountName: accountId,
    accountGroupId: "food",
    date: new Date("2026-02-10"),
    currency,
    value: toMoney(value),
    equityAccountSubtype: EquityAccountSubtype.EXPENSE,
  };
}
const group = { id: "food", name: "Food", parentGroupId: null };
const request = { accountBookId: "book", valuationMode: "annual" as const };
it("separates missing, offset, refund and empty scopes without losing the partial parent", async () => {
  const baseData = createBaseData({
    overrides: {
      allAccountGroups: [group],
      equityBookings: [
        expense("1", "unknown", 50, "EUR"),
        expense("2", "refund", -21),
        expense("3", "offset", 30),
        expense("4", "offset", -30),
      ],
    },
  });
  const total = await load({ ...request, baseData });
  expect(total.metrics.valuation).toEqual({
    expenses: "partial",
    savings: "partial",
    totalReturn: "partial",
  });
  expect(total.metrics.scopeOptions.expenses.map((a) => a.value)).toEqual(
    expect.arrayContaining([
      "account:unknown",
      "account:offset",
      "account:refund",
      "group:food",
    ]),
  );
  expect(total.cacheableFromPermanentValuationCache).toBe(false);
  for (const [scope, value, issue] of [
    ["group:food", -21, "partial"],
    ["account:unknown", 0, "unavailable"],
    ["account:refund", -21, undefined],
    ["account:offset", 0, undefined],
    ["account:empty", 0, undefined],
  ] as const) {
    const { metrics } = await load({
      ...request,
      baseData,
      metricScopeFilter: { metric: "expenses", scope },
    });
    expect(metrics.scopedMetricValue?.toNumber()).toBe(value);
    expect(metrics.valuation?.expenses).toBe(issue);
  }
  const standalone = await load({ accountBookId: "book", baseData });
  const monthly = await load({
    accountBookId: "book",
    baseData,
    valuationMode: "embedded",
    metricScopeFilter: { metric: "expenses", scope: "account:unknown" },
  });
  expect(monthly.metrics.valuation?.expenses).toBe("unavailable");
  expect(monthly.metrics.scopeOptions.expenses).toEqual(
    standalone.metrics.scopeOptions.expenses,
  );
  expect(standalone.metrics.valuation).toBeUndefined();
  expect(standalone.metrics.scopeOptions.expenses.map((a) => a.value)).toEqual([
    "group:food",
    "account:refund",
  ]);
});

it("keeps missing cash and gain scopes available while an unpriced expense is not zero", async () => {
  const missing = expense("1", "unknown", 25, "EUR");
  const gain = {
    ...missing,
    id: "gain",
    transactionId: "gain",
    equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
  };
  const baseData = createBaseData({
    overrides: {
      equityBookings: [missing, gain],
      explicitCounterparts: [
        { transactionId: "gain", accountId: "cash", accountName: "Cash" },
      ],
      cashFlowTransactions: [
        {
          id: "cash",
          bookings: [
            {
              ...missing,
              account: {
                id: "cash",
                name: "Cash",
                groupId: null,
                type: AccountType.BALANCE,
                isCashAccount: true,
              },
            },
            {
              ...missing,
              id: "other",
              value: toMoney(-25),
              account: {
                id: "unknown",
                name: "Expense",
                groupId: null,
                type: AccountType.EQUITY,
                isCashAccount: false,
              },
            },
          ],
        },
      ],
    },
  });
  const { metrics } = await load({ ...request, baseData });
  expect(metrics.valuation).toMatchObject({
    cashFlow: "unavailable",
    expenses: "unavailable",
    gainsLosses: "unavailable",
    totalReturn: "unavailable",
  });
  expect(metrics.scopeOptions.cashFlow.map((a) => a.value)).toContain(
    "account:cash",
  );
  expect(metrics.scopeOptions.gainsLosses.map((a) => a.value)).toContain(
    "gain-loss-account:cash",
  );
  const monthly = await load({
    accountBookId: "book",
    baseData,
    valuationMode: "embedded",
    metricScopeFilter: {
      metric: "gainsLosses",
      scope: "gain-loss-account:cash",
    },
  });
  expect(monthly.metrics.valuation?.gainsLosses).toBe("unavailable");
  expect(monthly.metrics.scopeOptions.gainsLosses).toEqual([]);
  expect(monthly.metrics.scopeOptions.cashFlow).toEqual([]);
  expect(monthly.metrics.scopeOptions.expenses).toEqual([]);
});

it.each(["annual", "embedded"] as const)(
  "classifies %s balance issues by side and selected Net Worth scope, ignoring inactive accounts",
  async (valuationMode) => {
    const accounts = ["bank", "debt", "empty"].map((id) => ({
      ...moneyFields,
      id,
      name: id,
      groupId: "food",
      type: AccountType.BALANCE,
      currency: id === "bank" ? "CHF" : "EUR",
      assetClassId: null,
      isCashAccount: false,
    }));
    const baseData = createBaseData({
      overrides: {
        allAccountGroups: [group],
        baseAssetLiabilityAccounts: accounts,
        endOfPeriodRawBalances: [
          { accountId: "bank", rawBalance: toMoney(90) },
          { accountId: "debt", rawBalance: toMoney(-40) },
        ],
      },
    });
    for (const [scope, value, issue] of [
      ["group:food", 90, "partial"],
      ["account:bank", 90, undefined],
      ["account:debt", 0, "unavailable"],
      ["account:empty", 0, undefined],
    ] as const) {
      const { metrics } = await load({
        ...request,
        valuationMode,
        baseData,
        metricScopeFilter: { metric: "netWorth", scope },
      });
      expect(metrics.incomplete).toEqual({ flows: false, balances: true });
      expect(metrics.valuation?.liabilities).toBe("unavailable");
      expect(metrics.valuation?.assets).toBeUndefined();
      expect(metrics.valuation?.netWorth).toBe(issue);
      expect(metrics.scopedMetricValue?.toNumber()).toBe(value);
    }
  },
);
