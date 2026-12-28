import { addUtcDays } from "@/shared/date";
import { exampleFunds } from "./-flow-of-funds/fixtures";
import {
  PERIOD_MONTH_NAMES,
  PERIOD_PRESET_LAST_12_MONTHS,
  formatExplicitPeriodSelectionLabel,
  getExplicitPeriodDateRange,
  parseRollingPeriod,
  resolveRollingEnd,
  parseExplicitMonthPeriod,
  parseExplicitYearPeriod,
} from "@/shared/reporting/period";
import {
  DEFAULT_PERIOD_VALUE,
  PERIOD_PRESET_LAST_MONTH,
  PERIOD_PRESET_LAST_YEAR,
  PERIOD_PRESET_MTD,
  PERIOD_PRESET_YTD,
} from "@/shared/reporting/period";
import type { ReportPageViewProps } from "./-page-view";

export const STORYBOOK_ACCOUNT_BOOK_ID = "storybook-book";

export function clearReportStorySessionStorage(accountBookId: string) {
  if (typeof window === "undefined") {
    return;
  }

  const storageKeys = [
    `cashfolio:flowOfFunds:${accountBookId}`,
    `cashfolio:flowOfFunds:${accountBookId}:cash:sources`,
    `cashfolio:flowOfFunds:${accountBookId}:cash:sources:assetClass`,
    `cashfolio:reportPageState:${accountBookId}`,
    `cashfolio:periodExpandedGroups:${accountBookId}:breakdown:expense`,
    `cashfolio:periodExpandedGroups:${accountBookId}:breakdown:income`,
    `cashfolio:periodExpandedGroups:${accountBookId}:breakdown:cashFlow`,
    `cashfolio:periodExpandedGroups:${accountBookId}:allocation:asset`,
    `cashfolio:periodExpandedGroups:${accountBookId}:allocation:liability`,
    `cashfolio:periodExpandedGroups:${accountBookId}:gains-losses`,
    ...["accountStructure", "assetClass"].flatMap((grouping) => [
      `cashfolio:periodExpandedGroups:${accountBookId}:allocation:asset:${grouping}`,
      `cashfolio:periodExpandedGroups:${accountBookId}:allocation:liability:${grouping}`,
      `cashfolio:periodExpandedGroups:${accountBookId}:gains-losses:v3:${grouping}`,
    ]),
  ];

  for (const storageKey of storageKeys) {
    window.sessionStorage.removeItem(storageKey);
  }
}

export function deriveOverviewFromSelectedPeriodValue(
  selectedPeriodValue: string,
): ReportPageViewProps["overview"] {
  const maxDate = new Date(baseOverview.maxDate);
  const currentYear = maxDate.getUTCFullYear();
  const currentMonth = maxDate.getUTCMonth();
  const lastMonthDate = new Date(Date.UTC(currentYear, currentMonth - 1, 1));

  const rolling = parseRollingPeriod(selectedPeriodValue);
  if (rolling || selectedPeriodValue === PERIOD_PRESET_LAST_12_MONTHS) {
    const start = new Date(baseOverview.minBookingDate);
    const end = resolveRollingEnd(rolling, maxDate, start);
    const { from, toExclusive } = getExplicitPeriodDateRange(end, start);
    return {
      ...baseOverview,
      selectedPeriodValue,
      selectedPeriodSpecifier: rolling
        ? "rolling"
        : PERIOD_PRESET_LAST_12_MONTHS,
      selectedGranularity: "rolling",
      selectedPeriodLabel: formatExplicitPeriodSelectionLabel(
        end,
        "en-US",
        start,
      ),
      selectedYear: end.year,
      selectedMonth: end.month,
      periodDateRange: {
        from: from.toISOString(),
        to: addUtcDays(toExclusive, -1).toISOString(),
      },
    };
  }

  const explicitMonth = parseExplicitMonthPeriod(selectedPeriodValue);
  if (explicitMonth) {
    return {
      ...baseOverview,
      selectedPeriodValue: explicitMonth.value,
      selectedPeriodSpecifier: "month",
      selectedPeriodLabel: `${PERIOD_MONTH_NAMES[explicitMonth.month]} ${explicitMonth.year}`,
      selectedGranularity: "month",
      selectedYear: explicitMonth.year,
      selectedMonth: explicitMonth.month,
    };
  }

  const explicitYear = parseExplicitYearPeriod(selectedPeriodValue);
  if (explicitYear) {
    return {
      ...baseOverview,
      selectedPeriodValue: explicitYear.value,
      selectedPeriodSpecifier: "year",
      selectedPeriodLabel: explicitYear.value,
      selectedGranularity: "year",
      selectedYear: explicitYear.year,
      selectedMonth: null,
    };
  }

  if (selectedPeriodValue === PERIOD_PRESET_MTD) {
    return {
      ...baseOverview,
      selectedPeriodValue: PERIOD_PRESET_MTD,
      selectedPeriodSpecifier: "mtd",
      selectedPeriodLabel: `${PERIOD_MONTH_NAMES[currentMonth]} ${currentYear}`,
      selectedGranularity: "month",
      selectedYear: currentYear,
      selectedMonth: currentMonth,
    };
  }

  if (selectedPeriodValue === PERIOD_PRESET_YTD) {
    return {
      ...baseOverview,
      selectedPeriodValue: PERIOD_PRESET_YTD,
      selectedPeriodSpecifier: "ytd",
      selectedPeriodLabel: String(currentYear),
      selectedGranularity: "year",
      selectedYear: currentYear,
      selectedMonth: null,
    };
  }

  if (selectedPeriodValue === PERIOD_PRESET_LAST_YEAR) {
    return {
      ...baseOverview,
      selectedPeriodValue: PERIOD_PRESET_LAST_YEAR,
      selectedPeriodSpecifier: "last-year",
      selectedPeriodLabel: String(currentYear - 1),
      selectedGranularity: "year",
      selectedYear: currentYear - 1,
      selectedMonth: null,
    };
  }

  return {
    ...baseOverview,
    selectedPeriodValue: PERIOD_PRESET_LAST_MONTH,
    selectedPeriodSpecifier: "last-month",
    selectedPeriodLabel: `${PERIOD_MONTH_NAMES[lastMonthDate.getUTCMonth()]} ${lastMonthDate.getUTCFullYear()}`,
    selectedGranularity: "month",
    selectedYear: lastMonthDate.getUTCFullYear(),
    selectedMonth: lastMonthDate.getUTCMonth(),
  };
}

type Overview = ReportPageViewProps["overview"];
type AccountBreakdowns =
  Overview["accountBreakdownsByGrouping"]["accountStructure"];
const originalOverview: Omit<Overview, "accountBreakdownsByGrouping"> &
  Omit<AccountBreakdowns, "gainsLossesBreakdown"> & {
    gainsLossesBreakdown: Pick<
      AccountBreakdowns["gainsLossesBreakdown"],
      "hierarchy"
    >;
  } = {
  bookRevision: "example",
  historyScopeTotals: null,
  flowOfFunds: {
    all: exampleFunds(false),
    cash: exampleFunds(true),
    revision: "example",
  },
  selectedPeriodValue: DEFAULT_PERIOD_VALUE,
  selectedPeriodSpecifier: "last-month",
  selectedPeriodLabel: "February 2026",
  selectedGranularity: "month",
  selectedYear: 2026,
  selectedMonth: 1,
  hasCashAccounts: true,
  periodDateRange: {
    from: "2026-02-01T00:00:00.000Z",
    to: "2026-02-28T00:00:00.000Z",
  },
  minBookingDate: "2021-03-01T00:00:00.000Z",
  maxDate: "2026-03-28T00:00:00.000Z",
  availableYears: [2026, 2025, 2024, 2023, 2022, 2021],
  currentMonthValue: "2026-03",
  currentYearValue: "2026",
  referenceCurrency: "CHF",
  bookingsCount: 92,
  convertedBookingsCount: 90,
  skippedBookingsCount: 2,
  stats: {
    totalReturn: 4200,
    savings: 2500,
    cashFlow: 2100,
    income: 8000,
    expenses: 5500,
    gainsLosses: 1700,
    endOfPeriodNetWorth: 245_000,
    endOfPeriodAssets: 310_000,
    endOfPeriodLiabilities: 65_000,
    explicitGainLoss: 1200,
    realizedGainLoss: 1500,
    unrealizedGainLoss: 200,
  },
  expenseBreakdown: {
    totalAmount: 5500,
    hasHiddenAmountDiscrepancy: false,
    hiddenAmountDiscrepancyNodeIds: [],
    items: [
      {
        id: "group:housing",
        label: "Housing",
        kind: "group",
        amount: 1900,
        percentage: 34.5,
      },
      {
        id: "group:food",
        label: "Food",
        kind: "group",
        amount: 1400,
        percentage: 25.5,
      },
      {
        id: "group:transport",
        label: "Transportation",
        kind: "group",
        amount: 950,
        percentage: 17.3,
      },
      {
        id: "account:account-subscriptions",
        label: "Subscriptions",
        kind: "account",
        amount: 700,
        percentage: 12.7,
      },
      {
        id: "group:other",
        label: "Other",
        kind: "group",
        amount: 550,
        percentage: 10,
      },
    ],
    hierarchy: [
      {
        id: "group:housing",
        label: "Housing",
        kind: "group",
        amount: 1900,
        children: [
          {
            id: "account:account-rent",
            label: "Rent",
            kind: "account",
            amount: 1600,
            children: [],
          },
          {
            id: "account:account-utilities",
            label: "Utilities",
            kind: "account",
            amount: 300,
            children: [],
          },
        ],
      },
      {
        id: "group:food",
        label: "Food",
        kind: "group",
        amount: 1400,
        children: [
          {
            id: "account:account-groceries",
            label: "Groceries",
            kind: "account",
            amount: 900,
            children: [],
          },
          {
            id: "account:account-dining",
            label: "Dining",
            kind: "account",
            amount: 500,
            children: [],
          },
        ],
      },
      {
        id: "group:transport",
        label: "Transportation",
        kind: "group",
        amount: 950,
        children: [
          {
            id: "account:account-transit",
            label: "Transit",
            kind: "account",
            amount: 550,
            children: [],
          },
          {
            id: "account:account-fuel",
            label: "Fuel",
            kind: "account",
            amount: 400,
            children: [],
          },
        ],
      },
      {
        id: "account:account-subscriptions",
        label: "Subscriptions",
        kind: "account",
        amount: 700,
        children: [],
      },
      {
        id: "group:other",
        label: "Other",
        kind: "group",
        amount: 550,
        children: [
          {
            id: "account:account-other-expense",
            label: "Other Expense",
            kind: "account",
            amount: 550,
            children: [],
          },
        ],
      },
    ],
  },
  incomeBreakdown: {
    totalAmount: 8000,
    hasHiddenAmountDiscrepancy: false,
    hiddenAmountDiscrepancyNodeIds: [],
    items: [
      {
        id: "group:salary",
        label: "Salary",
        kind: "group",
        amount: 6200,
        percentage: 77.5,
      },
      {
        id: "group:investments",
        label: "Investments",
        kind: "group",
        amount: 1300,
        percentage: 16.3,
      },
      {
        id: "account:account-other-income",
        label: "Other Income",
        kind: "account",
        amount: 500,
        percentage: 6.3,
      },
    ],
    hierarchy: [
      {
        id: "group:salary",
        label: "Salary",
        kind: "group",
        amount: 6200,
        children: [
          {
            id: "account:account-main-salary",
            label: "Main Salary",
            kind: "account",
            amount: 6200,
            children: [],
          },
        ],
      },
      {
        id: "group:investments",
        label: "Investments",
        kind: "group",
        amount: 1300,
        children: [
          {
            id: "account:account-dividends",
            label: "Dividends",
            kind: "account",
            amount: 900,
            children: [],
          },
          {
            id: "account:account-interest",
            label: "Interest",
            kind: "account",
            amount: 400,
            children: [],
          },
        ],
      },
      {
        id: "account:account-other-income",
        label: "Other Income",
        kind: "account",
        amount: 500,
        children: [],
      },
    ],
  },
  cashFlowBreakdown: {
    totalAmount: 2100,
    hasHiddenAmountDiscrepancy: false,
    hiddenAmountDiscrepancyNodeIds: [],
    items: [
      {
        id: "account:account-main-cash",
        label: "Main Cash",
        kind: "account",
        amount: 2600,
        percentage: 74.3,
      },
      {
        id: "account:account-pocket-cash",
        label: "Pocket Cash",
        kind: "account",
        amount: -700,
        percentage: 20,
      },
      {
        id: "account:account-savings-cash",
        label: "Savings Cash",
        kind: "account",
        amount: 200,
        percentage: 5.7,
      },
    ],
    hierarchy: [
      {
        id: "account:account-main-cash",
        label: "Main Cash",
        kind: "account",
        amount: 2600,
        children: [],
      },
      {
        id: "account:account-pocket-cash",
        label: "Pocket Cash",
        kind: "account",
        amount: -700,
        children: [],
      },
      {
        id: "account:account-savings-cash",
        label: "Savings Cash",
        kind: "account",
        amount: 200,
        children: [],
      },
    ],
  },
  assetBreakdown: {
    totalAmount: 25000,
    hasHiddenAmountDiscrepancy: false,
    hiddenAmountDiscrepancyNodeIds: [],
    skippedMissingReferenceBalanceCount: 1,
    items: [
      {
        id: "group:investments",
        label: "Investments",
        kind: "group",
        amount: 15000,
        percentage: 60,
      },
      {
        id: "group:cash",
        label: "Cash",
        kind: "group",
        amount: 10000,
        percentage: 40,
      },
    ],
    hierarchy: [
      {
        id: "group:investments",
        label: "Investments",
        kind: "group",
        amount: 15000,
        children: [
          {
            id: "account:account-etf",
            label: "ETF Portfolio",
            kind: "account",
            amount: 12000,
            children: [],
          },
          {
            id: "account:account-stocks",
            label: "Stocks",
            kind: "account",
            amount: 3000,
            children: [],
          },
        ],
      },
      {
        id: "group:cash",
        label: "Cash",
        kind: "group",
        amount: 10000,
        children: [
          {
            id: "account:account-checking",
            label: "Checking",
            kind: "account",
            amount: 10000,
            children: [],
          },
        ],
      },
    ],
  },
  liabilityBreakdown: {
    totalAmount: 5400,
    hasHiddenAmountDiscrepancy: false,
    hiddenAmountDiscrepancyNodeIds: [],
    skippedMissingReferenceBalanceCount: 1,
    items: [
      {
        id: "group:debt",
        label: "Debt",
        kind: "group",
        amount: 5400,
        percentage: 100,
      },
    ],
    hierarchy: [
      {
        id: "group:debt",
        label: "Debt",
        kind: "group",
        amount: 5400,
        children: [
          {
            id: "account:account-credit-card",
            label: "Credit Card",
            kind: "account",
            amount: 1400,
            children: [],
          },
          {
            id: "account:account-personal-loan",
            label: "Personal Loan",
            kind: "account",
            amount: 4000,
            children: [],
          },
        ],
      },
    ],
  },
  gainsLossesBreakdown: {
    hierarchy: [
      {
        id: "asset-class:CASH_AND_CASH_EQUIVALENTS",
        label: "Cash & Cash Equivalents",
        realizedGainLoss: 200,
        unrealizedGainLoss: 80,
        totalGainLoss: 280,
        children: [
          {
            id: "gain-loss-investment:CASH_AND_CASH_EQUIVALENTS:CURRENCY:USD",
            label: "USD",
            realizedGainLoss: 200,
            unrealizedGainLoss: 80,
            totalGainLoss: 280,
            children: [
              {
                id: "gain-loss-account:account-cash-usd-1",
                label: "Cash Account USD 1",
                realizedGainLoss: 120,
                unrealizedGainLoss: 40,
                totalGainLoss: 160,
                children: [],
                account: {
                  id: "account-cash-usd-1",
                  assetClassId: "CASH_AND_CASH_EQUIVALENTS",
                  kind: "account",
                  explanation: null,
                  legacyScopes: [],
                  instrumentLabel: "USD",
                  sources: ["HOLDING"],
                  recordedGainLoss: 0,
                  calculatedRealizedGainLoss: 120,
                  calculatedUnrealizedGainLoss: 40,
                },
              },
              {
                id: "gain-loss-account:account-cash-usd-2",
                label: "Cash Account USD 2",
                realizedGainLoss: 80,
                unrealizedGainLoss: 40,
                totalGainLoss: 120,
                children: [],
                account: {
                  id: "account-cash-usd-2",
                  assetClassId: "CASH_AND_CASH_EQUIVALENTS",
                  kind: "account",
                  explanation: null,
                  legacyScopes: [],
                  instrumentLabel: "USD",
                  sources: ["HOLDING"],
                  recordedGainLoss: 0,
                  calculatedRealizedGainLoss: 80,
                  calculatedUnrealizedGainLoss: 40,
                },
              },
            ],
          },
        ],
      },
      {
        id: "asset-class:EQUITIES",
        label: "Equities",
        realizedGainLoss: 1060,
        unrealizedGainLoss: 100,
        totalGainLoss: 1160,
        children: [
          {
            id: "gain-loss-investment:EQUITIES:SECURITY:AAPL",
            label: "AAPL",
            realizedGainLoss: 1000,
            unrealizedGainLoss: 100,
            totalGainLoss: 1100,
            children: [
              {
                id: "gain-loss-account:account-aapl-trading",
                label: "AAPL Trading Account",
                realizedGainLoss: 1000,
                unrealizedGainLoss: 100,
                totalGainLoss: 1100,
                children: [],
                account: {
                  id: "account-aapl-trading",
                  assetClassId: "EQUITIES",
                  kind: "account",
                  explanation: null,
                  legacyScopes: [],
                  instrumentLabel: "AAPL / USD",
                  sources: ["HOLDING"],
                  recordedGainLoss: 0,
                  calculatedRealizedGainLoss: 1000,
                  calculatedUnrealizedGainLoss: 100,
                },
              },
            ],
          },
          {
            id: "gain-loss-investment:EQUITIES:managed-portfolios",
            label: "Total Value Accounts",
            realizedGainLoss: 60,
            unrealizedGainLoss: 0,
            totalGainLoss: 60,
            children: [
              {
                id: "gain-loss-account:account-fees",
                label: "Managed Equity Portfolio",
                realizedGainLoss: 60,
                unrealizedGainLoss: 0,
                totalGainLoss: 60,
                children: [],
                account: {
                  id: "account-fees",
                  assetClassId: "EQUITIES",
                  kind: "account",
                  explanation: null,
                  legacyScopes: [],
                  instrumentLabel: "CHF",
                  sources: ["EXPLICIT"],
                  recordedGainLoss: 60,
                  calculatedRealizedGainLoss: 0,
                  calculatedUnrealizedGainLoss: 0,
                },
              },
            ],
          },
        ],
      },
      {
        id: "asset-class:DIGITAL_ASSETS",
        label: "Digital Assets",
        realizedGainLoss: 300,
        unrealizedGainLoss: 20,
        totalGainLoss: 320,
        children: [
          {
            id: "gain-loss-investment:DIGITAL_ASSETS:CRYPTOCURRENCY:BTC",
            label: "BTC",
            realizedGainLoss: 300,
            unrealizedGainLoss: 20,
            totalGainLoss: 320,
            children: [
              {
                id: "gain-loss-account:account-btc-wallet",
                label: "BTC Wallet",
                realizedGainLoss: 300,
                unrealizedGainLoss: 20,
                totalGainLoss: 320,
                children: [],
                account: {
                  id: "account-btc-wallet",
                  assetClassId: "DIGITAL_ASSETS",
                  kind: "account",
                  explanation: null,
                  legacyScopes: [],
                  instrumentLabel: "BTC",
                  sources: ["HOLDING"],
                  recordedGainLoss: 0,
                  calculatedRealizedGainLoss: 300,
                  calculatedUnrealizedGainLoss: 20,
                },
              },
            ],
          },
        ],
      },
    ],
  },
};

const {
  assetBreakdown,
  liabilityBreakdown,
  gainsLossesBreakdown,
  ...commonOverview
} = originalOverview;
const gainLossTotals = (
  hierarchy: AccountBreakdowns["gainsLossesBreakdown"]["hierarchy"],
) => ({
  realizedGainLoss: hierarchy.reduce(
    (sum, node) => sum + node.realizedGainLoss,
    0,
  ),
  unrealizedGainLoss: hierarchy.reduce(
    (sum, node) => sum + node.unrealizedGainLoss,
    0,
  ),
  totalGainLoss: hierarchy.reduce((sum, node) => sum + node.totalGainLoss, 0),
});
const structureGainLossHierarchy = gainsLossesBreakdown.hierarchy.map(
  (node, i) => ({
    ...node,
    id: `group:${["cash", "investments", "crypto"][i]}`,
    label: ["Cash", "Investments", "Crypto"][i],
    children: node.children
      .flatMap((group) => group.children)
      .map((child) => ({
        ...child,
        id: `account:${child.account!.id}`,
      })),
  }),
);
const classAllocation = (
  breakdown: AccountBreakdowns["assetBreakdown"],
  liability = false,
): AccountBreakdowns["assetBreakdown"] => {
  const classes = liability
    ? ["unclassified"]
    : ["EQUITIES", "CASH_AND_CASH_EQUIVALENTS"];
  const labels = liability
    ? ["Unclassified"]
    : ["Equities", "Cash & Cash Equivalents"];
  return {
    ...breakdown,
    items: breakdown.items.map((node, i) => ({
      ...node,
      id: `asset-class:${classes[i]}`,
      label: labels[i],
    })),
    hierarchy: breakdown.hierarchy.map((node, i) => {
      const investments = new Map<string, (typeof node.children)[number]>();
      for (const account of node.children) {
        const [key, label] =
          account.id === "account:account-etf"
            ? ["managed-portfolios", "Total Value Accounts"]
            : account.id === "account:account-stocks"
              ? ["SECURITY:AAPL", "AAPL"]
              : ["CURRENCY:CHF", "CHF"];
        const id = `allocation-investment:${classes[i]}:${key}`;
        const group = investments.getOrInsertComputed(id, () => ({
          id,
          label,
          kind: "group",
          amount: 0,
          children: [],
        }));
        group.amount += account.amount;
        group.children.push({ ...account, accountGroupPath: [node.label] });
      }
      return {
        ...node,
        id: `asset-class:${classes[i]}`,
        label: labels[i],
        children: [...investments.values()].sort((a, b) => b.amount - a.amount),
      };
    }),
  };
};
export const baseOverview: Overview = {
  ...commonOverview,
  accountBreakdownsByGrouping: {
    accountStructure: {
      assetBreakdown,
      liabilityBreakdown,
      gainsLossesBreakdown: {
        hierarchy: structureGainLossHierarchy,
        ...gainLossTotals(structureGainLossHierarchy),
      },
    },
    assetClass: {
      assetBreakdown: classAllocation(assetBreakdown),
      liabilityBreakdown: classAllocation(liabilityBreakdown, true),
      gainsLossesBreakdown: {
        ...gainsLossesBreakdown,
        ...gainLossTotals(gainsLossesBreakdown.hierarchy),
      },
    },
  },
};
export function withAccountBreakdowns(
  changes: Partial<Omit<AccountBreakdowns, "gainsLossesBreakdown">> & {
    gainsLossesBreakdown?: Pick<
      AccountBreakdowns["gainsLossesBreakdown"],
      "hierarchy"
    >;
  },
): Overview {
  const breakdowns = {
    ...baseOverview.accountBreakdownsByGrouping.accountStructure,
    ...changes,
    gainsLossesBreakdown: changes.gainsLossesBreakdown
      ? {
          ...changes.gainsLossesBreakdown,
          ...gainLossTotals(changes.gainsLossesBreakdown.hierarchy),
        }
      : baseOverview.accountBreakdownsByGrouping.accountStructure
          .gainsLossesBreakdown,
  };
  return {
    ...baseOverview,
    accountBreakdownsByGrouping: {
      ...baseOverview.accountBreakdownsByGrouping,
      accountStructure: breakdowns,
    },
  };
}
