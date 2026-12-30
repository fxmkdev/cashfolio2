import {
  buildFlowValuation,
  gainDisplayContributions,
  type FlowActivity,
} from "./flow-valuation";
import type { ClassificationNode } from "../../../shared/classification/asset-class";
import type { GainLossAccountAttribution } from "../breakdown/period-gain-loss-attribution";
import { toNumericMoney } from "../../money-boundary";
import {
  toMoney,
  type Money,
  moneyAdd,
  moneyMultiply,
  moneyDivide,
  moneyAbs,
  moneySum,
} from "../../../shared/money";
import { type AccountType } from "../../../.prisma-client/enums";
import { formatMonthPeriodValue } from "../../../shared/reporting/period";
import { buildAvailableYears, round2 } from "../period-helpers";
import { buildBreakdownHierarchyWithMeta } from "../breakdown/period-breakdown-hierarchy";
import { buildBreakdownItems } from "../breakdown/period-breakdown-buckets";
import {
  activeRows,
  type AccountActivity,
} from "../breakdown/category-activity";
import { buildPeriodEndAllocationBreakdown } from "../breakdown/period-allocation-breakdown";
import { buildSignedBreakdownHierarchyWithMeta } from "../breakdown/period-signed-breakdown-hierarchy";

import type { PeriodOverviewEquityAggregation } from "./period-overview-aggregation";
import {
  buildGainsLossesBreakdown,
  type PeriodGainsLossesContribution,
} from "../breakdown/period-gains-losses-breakdown";
import {
  buildPeriodLabel,
  type NormalizedPeriodSelection,
} from "../period-selection";
import type { UserLocale } from "../../../user-locale";
import type { ReportingGrouping } from "../../../shared/reporting/reporting-grouping";
import {
  resolveGroupPathToRoot,
  type BreakdownHierarchyAccumulatorItem,
  type PeriodGroupNode,
} from "../breakdown/period-breakdown-state";

// History includes refunds and offsetting accounts that the breakdown can hide.
// Aggregate exact amounts before rounding each group independently.
export function buildHistoryScopeTotals(
  accounts: Map<string, BreakdownHierarchyAccumulatorItem>,
  groupById: Map<string, PeriodGroupNode>,
) {
  const totals = new Map<string, Money>();
  for (const { accountId, groupId, amount } of accounts.values()) {
    totals.set(`account:${accountId}`, amount);
    if (!groupId) continue;
    for (const group of resolveGroupPathToRoot({ groupId, groupById })) {
      const key = `group:${group.id}`;
      totals.set(key, moneyAdd(totals.get(key) ?? 0, amount));
    }
  }
  return Object.fromEntries(
    Array.from(totals, ([key, value]) => [key, round2(value)]),
  );
}

export function categoryBreakdown(
  accounts: Map<string, BreakdownHierarchyAccumulatorItem>,
  groupById: Map<string, PeriodGroupNode>,
  activity: AccountActivity[] = [],
) {
  const breakdown = buildBreakdownHierarchyWithMeta({
    items: Array.from(accounts.values()),
    groupById,
    includeTableHierarchy: true,
  });
  const chart = buildBreakdownItems(
    breakdown.hierarchy.map(({ id, label, kind, amount }) => ({
      id,
      label,
      kind,
      amount,
    })),
  );
  return {
    ...chart,
    ...breakdown,
    ...unvaluedAccounts(accounts, groupById, activity),
  };
}

function unvaluedAccounts(
  accounts: Map<string, BreakdownHierarchyAccumulatorItem>,
  groupById: Map<string, PeriodGroupNode>,
  activity: AccountActivity[],
) {
  // A skipped booking can belong to an otherwise valued account or group.
  const missing = activity.filter(
    (booking) => !accounts.has(booking.accountId),
  );
  const valued = missing.length
    ? buildHistoryScopeTotals(accounts, groupById)
    : {};
  const unvaluedRows = Array.from(activeRows(missing, groupById)).filter(
    (row) => !Object.hasOwn(valued, row.id),
  );
  return { ...(unvaluedRows.length > 0 && { unvaluedRows }) };
}

type PeriodOverviewAssetLiabilityAccount = {
  id: string;
  name: string;
  groupId: string | null;
  type: AccountType;
};

type PeriodOverviewEndOfPeriodStats = {
  assets: Money;
  liabilities: Money;
  netWorth: Money;
  convertedBalanceByAccountId: Map<string, Money | null>;
};

type OverviewArgs = {
  assetClasses?: readonly ClassificationNode[];
  selection: NormalizedPeriodSelection;
  minPeriodDate: Date;
  currentDay: Date;
  referenceCurrency: string;
  groupById: Map<string, PeriodGroupNode>;
  assetLiabilityAccounts: PeriodOverviewAssetLiabilityAccount[];
  equityAggregation: PeriodOverviewEquityAggregation;
  activity?: FlowActivity;
  realizedGainLoss: Money;
  unrealizedGainLoss: Money;
  cashFlow: Money;
  cashFlowAmountByAccountId: Map<string, BreakdownHierarchyAccumulatorItem>;
  hasCashAccounts?: boolean;
  isBeforeAccountBookStart: boolean;
  endOfPeriodBalanceStats: PeriodOverviewEndOfPeriodStats;
  bookingsCount: number;
  convertedBookingsCount: number;
  skippedBookingsCount: number;
  gainLossAccountAttributionById?: ReadonlyMap<
    string,
    GainLossAccountAttribution
  >;
  gainsLossesContributions?: PeriodGainsLossesContribution[];
  gainLossStructure?: {
    accounts: Array<{ id: string; groupId: string | null }>;
    groupById: Map<string, PeriodGroupNode>;
  };
  locale?: UserLocale;
};

function cashBreakdown(args: OverviewArgs, activity?: FlowActivity) {
  const items = args.isBeforeAccountBookStart
    ? []
    : Array.from(args.cashFlowAmountByAccountId.values());
  const breakdown = buildSignedBreakdownHierarchyWithMeta({
    items,
    groupById: args.groupById,
    includeTableHierarchy: !!activity,
  });
  const absolute = moneySum(
    breakdown.hierarchy.map((node) => moneyAbs(node.amount)),
  );
  return {
    ...breakdown,
    ...unvaluedAccounts(
      args.cashFlowAmountByAccountId,
      args.groupById,
      Array.from(activity?.skippedCash.values() ?? []),
    ),
    totalAmount: round2(
      moneySum(breakdown.hierarchy.map((node) => node.amount)),
    ),
    items: breakdown.hierarchy.map(({ id, label, kind, amount }) => ({
      id,
      label,
      kind,
      amount,
      percentage: absolute.isZero()
        ? toMoney(0)
        : round2(moneyMultiply(moneyDivide(moneyAbs(amount), absolute), 100)),
    })),
  };
}

export function buildDecimalPeriodOverview(args: OverviewArgs) {
  const { income, expenses, explicitGainLoss } = args.equityAggregation;
  const realizedGainLoss = args.isBeforeAccountBookStart
    ? toMoney(0)
    : args.realizedGainLoss;
  const unrealizedGainLoss = args.isBeforeAccountBookStart
    ? toMoney(0)
    : args.unrealizedGainLoss;
  const gainsLosses = args.isBeforeAccountBookStart
    ? toMoney(0)
    : moneySum([explicitGainLoss, realizedGainLoss, unrealizedGainLoss]);

  const roundedIncome = round2(income);
  const roundedExpenses = round2(expenses);
  const roundedGainsLosses = round2(gainsLosses);
  const roundedCashFlow = round2(
    args.isBeforeAccountBookStart ? toMoney(0) : args.cashFlow,
  );
  const roundedSavings = round2(
    moneyAdd(roundedIncome, toMoney(roundedExpenses).neg()),
  );
  const roundedTotalReturn = round2(
    moneyAdd(roundedSavings, roundedGainsLosses),
  );
  const roundedEndOfPeriodAssets = round2(args.endOfPeriodBalanceStats.assets);
  const roundedEndOfPeriodLiabilities = round2(
    args.endOfPeriodBalanceStats.liabilities,
  );
  const roundedEndOfPeriodNetWorth = round2(
    args.endOfPeriodBalanceStats.netWorth,
  );

  const convertedPeriodEndBalances = args.assetLiabilityAccounts.map(
    (account) => ({
      accountId: account.id,
      accountName: account.name,
      groupId: account.groupId,
      accountType: account.type,
      assetClassId:
        args.gainLossAccountAttributionById?.get(account.id)?.assetClassId ??
        null,
      investmentGroup: args.gainLossAccountAttributionById?.get(account.id)
        ?.investmentGroup,
      convertedBalanceInReferenceCurrency:
        args.endOfPeriodBalanceStats.convertedBalanceByAccountId.get(
          account.id,
        ) ?? null,
    }),
  );

  const activity = args.selection.multiYear ? args.activity : undefined;
  const categoryActivity = Array.from(
    args.activity?.skippedCategories.values() ?? [],
  );
  const expenseBreakdown = categoryBreakdown(
    args.equityAggregation.expenseAmountByAccountId,
    args.groupById,
    categoryActivity.filter(
      (booking) => booking.equityAccountSubtype === "EXPENSE",
    ),
  );
  const incomeBreakdown = categoryBreakdown(
    args.equityAggregation.incomeAmountByAccountId,
    args.groupById,
    categoryActivity.filter(
      (booking) => booking.equityAccountSubtype === "INCOME",
    ),
  );
  const availableYears = buildAvailableYears({
    firstBookingDate: args.minPeriodDate,
    now: args.currentDay,
  });
  const contributions = gainDisplayContributions(
    args.gainsLossesContributions ?? [],
    activity,
  );
  const buildAccountBreakdowns = (grouping: ReportingGrouping) => ({
    assetBreakdown: buildPeriodEndAllocationBreakdown({
      side: "asset",
      assetClasses: args.assetClasses,
      grouping,
      items: convertedPeriodEndBalances,
      groupById: args.groupById,
    }),
    liabilityBreakdown: buildPeriodEndAllocationBreakdown({
      side: "liability",
      assetClasses: args.assetClasses,
      grouping,
      items: convertedPeriodEndBalances,
      groupById: args.groupById,
    }),
    gainsLossesBreakdown: buildGainsLossesBreakdown({
      assetClasses: args.assetClasses,
      contributions,
      includeZero: !!activity,
      accountAttributionById: args.gainLossAccountAttributionById,
      referenceCurrency: args.referenceCurrency,
      grouping,
      ...(args.gainLossStructure ?? {
        accounts: args.assetLiabilityAccounts,
        groupById: args.groupById,
      }),
    }),
  });

  const accountBreakdownsByGrouping = {
    accountStructure: buildAccountBreakdowns("accountStructure"),
    assetClass: buildAccountBreakdowns("assetClass"),
  };
  const historyScopeTotals =
    args.selection.granularity === "month"
      ? null
      : {
          expenses: buildHistoryScopeTotals(
            args.equityAggregation.expenseAmountByAccountId,
            args.groupById,
          ),
          income: buildHistoryScopeTotals(
            args.equityAggregation.incomeAmountByAccountId,
            args.groupById,
          ),
          cashFlow: buildHistoryScopeTotals(
            args.cashFlowAmountByAccountId,
            args.groupById,
          ),
        };
  const flowValuation =
    activity &&
    historyScopeTotals &&
    buildFlowValuation({
      activity,
      historyScopeTotals,
      groupById: args.groupById,
      gainHierarchies: Object.values(accountBreakdownsByGrouping).map(
        (b) => b.gainsLossesBreakdown.hierarchy,
      ),
    });
  return {
    ...(flowValuation &&
      Object.keys(flowValuation).length > 0 && { flowValuation }),
    ...(args.selection.multiYear && { multiYear: args.selection.multiYear }),
    selectedPeriodValue: args.selection.periodValue,
    selectedPeriodSpecifier: args.selection.periodSpecifier,
    selectedPeriodLabel:
      (args.selection.granularity === "rolling" ||
        args.selection.granularity === "multi-year") &&
      args.isBeforeAccountBookStart
        ? null
        : buildPeriodLabel(args.selection, args.locale),
    selectedGranularity: args.selection.granularity,
    selectedYear: args.selection.year,
    selectedMonth: args.selection.month,
    periodDateRange: {
      from: args.selection.from.toISOString(),
      to: args.selection.to.toISOString(),
    },
    minBookingDate: args.minPeriodDate.toISOString(),
    historyScopeTotals,
    maxDate: args.currentDay.toISOString(),
    availableYears,
    currentMonthValue: formatMonthPeriodValue(
      args.currentDay.getUTCFullYear(),
      args.currentDay.getUTCMonth(),
    ),
    currentYearValue: String(args.currentDay.getUTCFullYear()),
    referenceCurrency: args.referenceCurrency,
    hasCashAccounts: args.hasCashAccounts ?? false,
    bookingsCount: args.bookingsCount,
    convertedBookingsCount: args.convertedBookingsCount,
    skippedBookingsCount: args.skippedBookingsCount,
    stats: {
      totalReturn: roundedTotalReturn,
      savings: roundedSavings,
      cashFlow: roundedCashFlow,
      income: roundedIncome,
      expenses: roundedExpenses,
      gainsLosses: roundedGainsLosses,
      endOfPeriodNetWorth: roundedEndOfPeriodNetWorth,
      endOfPeriodAssets: roundedEndOfPeriodAssets,
      endOfPeriodLiabilities: roundedEndOfPeriodLiabilities,
      explicitGainLoss: round2(explicitGainLoss),
      realizedGainLoss: round2(realizedGainLoss),
      unrealizedGainLoss: round2(unrealizedGainLoss),
    },
    expenseBreakdown,
    incomeBreakdown,
    cashFlowBreakdown: cashBreakdown(args, activity),
    accountBreakdownsByGrouping,
  };
}
export function buildPeriodOverviewResponse(
  args: Parameters<typeof buildDecimalPeriodOverview>[0],
) {
  return toNumericMoney(buildDecimalPeriodOverview(args));
}
