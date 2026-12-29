import { toMoney } from "../../../shared/money";
import { describe, expect, it } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import {
  accumulateConvertedEquityBooking,
  createPeriodOverviewEquityAggregation,
} from "./period-overview-aggregation";
import {
  buildHistoryScopeTotals,
  buildPeriodOverviewResponse,
  categoryBreakdown,
} from "./period-overview-response";

function createSelection() {
  return {
    periodValue: "2026-01",
    periodSpecifier: "month" as const,
    granularity: "month" as const,
    year: 2026,
    month: 0,
    from: new Date("2026-01-01T00:00:00.000Z"),
    to: new Date("2026-01-31T00:00:00.000Z"),
    label: "Jan 2026",
  };
}

describe("period overview response", () => {
  it("flags only categories and groups with no converted period bookings", () => {
    const groupById = new Map([
      ["all", { id: "all", name: "All", parentGroupId: null }],
      ["food", { id: "food", name: "Food", parentGroupId: "all" }],
    ]);
    const travel = {
      accountId: "travel",
      accountName: "Travel",
      accountGroupId: "all",
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
    };
    const groceries = {
      ...travel,
      accountId: "groceries",
      accountName: "Groceries",
      accountGroupId: "food",
    };
    const result = categoryBreakdown(
      new Map([
        [
          "travel",
          {
            accountId: "travel",
            accountName: "Travel",
            groupId: "all",
            amount: toMoney(20),
          },
        ],
      ]),
      groupById,
      [travel, travel, groceries, groceries],
    );
    expect(result.unvaluedRows).toEqual([
      {
        id: "account:groceries",
        name: "Groceries",
        kind: "account",
        parentId: "group:food",
      },
      { id: "group:food", name: "Food", kind: "group", parentId: "group:all" },
    ]);
    expect(result.totalAmount.toNumber()).toBe(20);
  });

  it("includes refunds and rounds only after grouping history amounts", () => {
    const amounts = new Map(
      [
        ["a", "10.004"],
        ["b", "10.004"],
        ["refund", "-3"],
      ].map(([accountId, value]) => [
        accountId,
        {
          accountId,
          accountName: accountId,
          groupId: accountId === "refund" ? "all" : "food",
          amount: toMoney(value),
        },
      ]),
    );
    const groups = new Map([
      ["all", { id: "all", name: "All", parentGroupId: null }],
      ["food", { id: "food", name: "Food", parentGroupId: "all" }],
    ]);
    const totals = buildHistoryScopeTotals(amounts, groups);
    expect(totals["account:refund"].toNumber()).toBe(-3);
    expect(totals["account:a"].toNumber()).toBe(10);
    expect(totals["group:food"].toNumber()).toBe(20.01);
    expect(totals["group:all"].toNumber()).toBe(17.01);
  });
  it("keeps gains/losses zeroed before account-book start", () => {
    const equityAggregation = createPeriodOverviewEquityAggregation();
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "income-1",
          name: "Income",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.INCOME,
        },
      },
      convertedValue: toMoney(-100),
      aggregation: equityAggregation,
    });
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "expense-1",
          name: "Expense",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.EXPENSE,
        },
      },
      convertedValue: toMoney(40),
      aggregation: equityAggregation,
    });
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "gainloss-1",
          name: "Gain/Loss",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
        },
      },
      convertedValue: toMoney(-20),
      aggregation: equityAggregation,
    });

    const response = buildPeriodOverviewResponse({
      selection: createSelection(),
      minPeriodDate: new Date("2026-01-01T00:00:00.000Z"),
      currentDay: new Date("2026-02-01T00:00:00.000Z"),
      referenceCurrency: "CHF",
      groupById: new Map(),
      assetLiabilityAccounts: [],
      equityAggregation,
      realizedGainLoss: toMoney(12),
      unrealizedGainLoss: toMoney(8),
      cashFlow: toMoney(90),
      cashFlowAmountByAccountId: new Map(),
      isBeforeAccountBookStart: true,
      endOfPeriodBalanceStats: {
        assets: toMoney(0),
        liabilities: toMoney(0),
        netWorth: toMoney(0),
        convertedBalanceByAccountId: new Map(),
      },
      bookingsCount: 3,
      convertedBookingsCount: 3,
      skippedBookingsCount: 0,
    });

    expect(response.stats).toMatchObject({
      income: 100,
      expenses: 40,
      savings: 60,
      gainsLosses: 0,
      cashFlow: 0,
      totalReturn: 60,
      explicitGainLoss: 20,
      realizedGainLoss: 0,
      unrealizedGainLoss: 0,
    });
    expect(response.currentMonthValue).toBe("2026-02");
    expect(response.availableYears).toEqual([2026]);
    expect(
      response.accountBreakdownsByGrouping.assetClass.gainsLossesBreakdown
        .hierarchy,
    ).toEqual([]);
  });

  it("assembles breakdowns and end-of-period stats from converted balances", () => {
    const equityAggregation = createPeriodOverviewEquityAggregation();
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "income-1",
          name: "Income",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.INCOME,
        },
      },
      convertedValue: toMoney(-120),
      aggregation: equityAggregation,
    });
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "expense-1",
          name: "Expense",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.EXPENSE,
        },
      },
      convertedValue: toMoney(20),
      aggregation: equityAggregation,
    });
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "gainloss-1",
          name: "Gain/Loss",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
        },
      },
      convertedValue: toMoney(-10),
      aggregation: equityAggregation,
    });

    const response = buildPeriodOverviewResponse({
      selection: createSelection(),
      minPeriodDate: new Date("2025-01-01T00:00:00.000Z"),
      currentDay: new Date("2026-02-01T00:00:00.000Z"),
      referenceCurrency: "CHF",
      gainLossAccountAttributionById: new Map([
        [
          "asset-1",
          {
            assetClassId: null,
            kind: "account",
            explanation: null,
            investmentGroup: {
              key: "managed-portfolios",
              label: "Total Value Accounts",
            },
          },
        ],
        [
          "liability-1",
          {
            assetClassId: null,
            kind: "account",
            explanation: null,
            investmentGroup: { key: "CURRENCY:CHF", label: "CHF" },
          },
        ],
      ]),
      groupById: new Map(),
      assetLiabilityAccounts: [
        {
          id: "asset-1",
          name: "Cash",
          groupId: null,
          type: AccountType.BALANCE,
        },
        {
          id: "liability-1",
          name: "Credit Card",
          groupId: null,
          type: AccountType.BALANCE,
        },
      ],
      equityAggregation,
      realizedGainLoss: toMoney(5),
      unrealizedGainLoss: toMoney(15),
      cashFlow: toMoney(75),
      cashFlowAmountByAccountId: new Map([
        [
          "asset-1",
          {
            accountId: "asset-1",
            accountName: "Cash",
            groupId: null,
            amount: toMoney(90),
          },
        ],
        [
          "cash-negative",
          {
            accountId: "cash-negative",
            accountName: "Spending Cash",
            groupId: null,
            amount: toMoney(-15),
          },
        ],
      ]),
      isBeforeAccountBookStart: false,
      endOfPeriodBalanceStats: {
        assets: toMoney(100),
        liabilities: toMoney(40),
        netWorth: toMoney(60),
        convertedBalanceByAccountId: new Map([
          ["asset-1", toMoney(100)],
          ["liability-1", toMoney(-40)],
        ]),
      },
      bookingsCount: 5,
      convertedBookingsCount: 5,
      skippedBookingsCount: 0,
      gainsLossesContributions: [
        {
          sourceKind: "HOLDING",
          accountId: "account-usd-cash-1",
          accountName: "USD Cash 1",
          unit: Unit.CURRENCY,
          currency: "usd",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(4),
          unrealizedGainLoss: toMoney(1),
        },
        {
          sourceKind: "HOLDING",
          accountId: "account-usd-cash-2",
          accountName: "USD Cash 2",
          unit: Unit.CURRENCY,
          currency: "USD",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(1),
          unrealizedGainLoss: toMoney(-1),
        },
        {
          sourceKind: "HOLDING",
          accountId: "account-chf-cash",
          accountName: "CHF Cash",
          unit: Unit.CURRENCY,
          currency: "chf",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(0),
          unrealizedGainLoss: toMoney(0),
        },
        {
          sourceKind: "HOLDING",
          accountId: "account-aapl",
          accountName: "AAPL Trading",
          unit: Unit.SECURITY,
          currency: null,
          cryptocurrency: null,
          symbol: "aapl",
          tradeCurrency: "usd",
          realizedGainLoss: toMoney(1),
          unrealizedGainLoss: toMoney(9),
        },
        {
          sourceKind: "HOLDING",
          accountId: "account-btc",
          accountName: "BTC Wallet",
          unit: Unit.CRYPTOCURRENCY,
          currency: null,
          cryptocurrency: "btc",
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(-1),
          unrealizedGainLoss: toMoney(6),
        },
        {
          sourceKind: "EXPLICIT",
          accountId: "account-fees",
          accountName: "Fees Account",
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(10),
          unrealizedGainLoss: toMoney(0),
        },
      ],
    });

    expect(response.stats).toMatchObject({
      income: 120,
      expenses: 20,
      savings: 100,
      gainsLosses: 30,
      cashFlow: 75,
      realizedGainLoss: 5,
      unrealizedGainLoss: 15,
      explicitGainLoss: 10,
      totalReturn: 130,
      endOfPeriodAssets: 100,
      endOfPeriodLiabilities: 40,
      endOfPeriodNetWorth: 60,
    });
    expect(
      response.accountBreakdownsByGrouping.accountStructure.assetBreakdown
        .totalAmount,
    ).toBe(100);
    expect(
      response.accountBreakdownsByGrouping.accountStructure.liabilityBreakdown
        .totalAmount,
    ).toBe(40);
    expect(response.incomeBreakdown.totalAmount).toBe(120);
    expect(
      response.accountBreakdownsByGrouping.assetClass.assetBreakdown
        .hierarchy[0].children[0],
    ).toMatchObject({
      id: "allocation-investment:unclassified:managed-portfolios",
      label: "Total Value Accounts",
      children: [{ id: "account:asset-1", accountGroupPath: [] }],
    });
    expect(
      response.accountBreakdownsByGrouping.assetClass.liabilityBreakdown
        .hierarchy[0].children[0],
    ).toMatchObject({
      id: "allocation-investment:unclassified:CURRENCY:CHF",
      label: "CHF",
    });
    expect(response.expenseBreakdown.totalAmount).toBe(20);
    expect(response.cashFlowBreakdown).toMatchObject({
      totalAmount: 75,
      items: [
        {
          id: "account:asset-1",
          label: "Cash",
          kind: "account",
          amount: 90,
          percentage: 85.71,
        },
        {
          id: "account:cash-negative",
          label: "Spending Cash",
          kind: "account",
          amount: -15,
          percentage: 14.29,
        },
      ],
      hierarchy: [
        {
          id: "account:asset-1",
          label: "Cash",
          kind: "account",
          amount: 90,
          children: [],
        },
        {
          id: "account:cash-negative",
          label: "Spending Cash",
          kind: "account",
          amount: -15,
          children: [],
        },
      ],
    });
    expect(
      response.accountBreakdownsByGrouping.assetClass.gainsLossesBreakdown
        .hierarchy,
    ).toMatchObject([
      {
        id: "asset-class:unclassified",
        label: "Unclassified",
        children: [
          {
            label: "AAPL",
            children: [
              {
                id: "gain-loss-account:account-aapl",
                label: "AAPL Trading",
                realizedGainLoss: 1,
                unrealizedGainLoss: 9,
                totalGainLoss: 10,
              },
            ],
          },
          {
            label: "BTC",
            children: [
              {
                id: "gain-loss-account:account-btc",
                label: "BTC Wallet",
                realizedGainLoss: -1,
                unrealizedGainLoss: 6,
                totalGainLoss: 5,
              },
            ],
          },
          {
            label: "Unknown Unit",
            children: [
              {
                id: "gain-loss-account:account-fees",
                label: "Fees Account",
                realizedGainLoss: 10,
                unrealizedGainLoss: 0,
                totalGainLoss: 10,
              },
            ],
          },
          {
            label: "USD",
            children: [
              {
                id: "gain-loss-account:account-usd-cash-1",
                label: "USD Cash 1",
                realizedGainLoss: 4,
                unrealizedGainLoss: 1,
                totalGainLoss: 5,
              },
              {
                id: "gain-loss-account:account-usd-cash-2",
                label: "USD Cash 2",
                realizedGainLoss: 1,
                unrealizedGainLoss: -1,
                totalGainLoss: 0,
              },
            ],
          },
        ],
        realizedGainLoss: 15,
        unrealizedGainLoss: 15,
        totalGainLoss: 30,
      },
    ]);
  });

  it("rounds gains/losses breakdown node values to 2 decimals", () => {
    const equityAggregation = createPeriodOverviewEquityAggregation();
    accumulateConvertedEquityBooking({
      booking: {
        account: {
          id: "gainloss-1",
          name: "Gain/Loss",
          groupId: null,
          equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS,
        },
      },
      convertedValue: toMoney(-0.335),
      aggregation: equityAggregation,
    });

    const response = buildPeriodOverviewResponse({
      selection: createSelection(),
      minPeriodDate: new Date("2025-01-01T00:00:00.000Z"),
      currentDay: new Date("2026-02-01T00:00:00.000Z"),
      referenceCurrency: "CHF",
      groupById: new Map(),
      assetLiabilityAccounts: [],
      equityAggregation,
      realizedGainLoss: toMoney(4.444),
      unrealizedGainLoss: toMoney(-1.111),
      cashFlow: toMoney(0),
      cashFlowAmountByAccountId: new Map(),
      isBeforeAccountBookStart: false,
      endOfPeriodBalanceStats: {
        assets: toMoney(0),
        liabilities: toMoney(0),
        netWorth: toMoney(0),
        convertedBalanceByAccountId: new Map(),
      },
      bookingsCount: 1,
      convertedBookingsCount: 1,
      skippedBookingsCount: 0,
      gainsLossesContributions: [
        {
          sourceKind: "HOLDING",
          accountId: "account-usd-cash",
          accountName: "USD Cash",
          unit: Unit.CURRENCY,
          currency: "USD",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(4.444),
          unrealizedGainLoss: toMoney(-1.111),
        },
        {
          sourceKind: "EXPLICIT",
          accountId: "account-fees",
          accountName: "Fees Account",
          unit: Unit.CURRENCY,
          currency: "CHF",
          cryptocurrency: null,
          symbol: null,
          tradeCurrency: null,
          realizedGainLoss: toMoney(0.335),
          unrealizedGainLoss: toMoney(0),
        },
      ],
    });

    expect(response.stats).toMatchObject({
      realizedGainLoss: 4.44,
      unrealizedGainLoss: -1.11,
      gainsLosses: 3.67,
      explicitGainLoss: 0.34,
    });
    expect(
      response.accountBreakdownsByGrouping.assetClass.gainsLossesBreakdown
        .hierarchy,
    ).toMatchObject([
      {
        id: "asset-class:unclassified",
        label: "Unclassified",
        children: [
          {
            label: "Unknown Unit",
            children: [
              {
                id: "gain-loss-account:account-fees",
                label: "Fees Account",
                realizedGainLoss: 0.34,
                unrealizedGainLoss: 0,
                totalGainLoss: 0.34,
              },
            ],
          },
          {
            label: "USD",
            children: [
              {
                id: "gain-loss-account:account-usd-cash",
                label: "USD Cash",
                realizedGainLoss: 4.44,
                unrealizedGainLoss: -1.11,
                totalGainLoss: 3.33,
              },
            ],
          },
        ],
        realizedGainLoss: 4.78,
        unrealizedGainLoss: -1.11,
        totalGainLoss: 3.67,
      },
    ]);
  });
});
