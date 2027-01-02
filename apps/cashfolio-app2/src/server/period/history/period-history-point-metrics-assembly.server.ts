import { historyChildren } from "./history-children";
import { annualValuation } from "./annual-valuation.server";
import { gainDisplayContributions } from "../overview/flow-valuation";
import { buildGainLossAccountAttribution } from "../breakdown/period-gain-loss-attribution";
import { prepareGainLossStructure } from "../period-calculation-context";
import { toMoney, moneyAdd, moneySum } from "../../../shared/money";
import { round2 } from "../period-helpers";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import {
  buildNetWorthHistoryScopeAmountMap,
  buildHistoryGainLossScopeOptions,
  buildHistoryScopeOptions,
  buildNetWorthHistoryScopeOptions,
  resolveScopedMetricValue,
  type HistoryMetricScopeFilter,
} from "./period-history-scopes.server";
import { buildGainsLossesBreakdown } from "../breakdown/period-gains-losses-breakdown";
import type {
  PeriodHistoryPointMetrics,
  PeriodHistoryPointMetricsResult,
} from "./period-history-point-metrics-types";
import type { HistoryPointValuations } from "./period-history-point-metrics-valuation.server";

export function createEmptyHistoryPointMetrics(
  scoped: boolean,
): PeriodHistoryPointMetricsResult {
  return {
    metrics: {
      totalReturn: toMoney(0),
      savings: toMoney(0),
      cashFlow: toMoney(0),
      income: toMoney(0),
      expenses: toMoney(0),
      gainsLosses: toMoney(0),
      assets: toMoney(0),
      liabilities: toMoney(0),
      netWorth: toMoney(0),
      scopeOptions: {
        cashFlow: [],
        income: [],
        expenses: [],
        gainsLosses: [],
        netWorth: [],
      },
      scopedMetricValue: scoped ? toMoney(0) : undefined,
    } satisfies PeriodHistoryPointMetrics,
    cacheableFromPermanentValuationCache: true,
  };
}

function gainHierarchies(
  baseData: PeriodBaseData,
  valuations: HistoryPointValuations,
  includeZero: boolean,
) {
  const contributions = gainDisplayContributions(
    Array.from(valuations.gainsLossesContributionByKey.values()),
    includeZero ? valuations.activity : undefined,
  );
  const gains = {
    contributions,
    includeZero,
    accountAttributionById: buildGainLossAccountAttribution(
      baseData,
      contributions,
    ),
    referenceCurrency: baseData.referenceCurrency,
  };
  return [
    buildGainsLossesBreakdown({ ...gains, assetClasses: baseData.assetClasses })
      .hierarchy,
    buildGainsLossesBreakdown({
      ...gains,
      grouping: "accountStructure",
      ...prepareGainLossStructure(baseData),
    }).hierarchy,
  ] as const;
}

export function assembleHistoryPointMetrics(args: {
  annualReport?: boolean;
  baseData: PeriodBaseData;
  valuations: HistoryPointValuations;
  metricScopeFilter?: HistoryMetricScopeFilter;
}): PeriodHistoryPointMetricsResult {
  const { baseData } = args;
  const activity = args.annualReport ? args.valuations.activity : undefined;
  const {
    equityAggregation,
    holdingGainLossTotals,
    endOfPeriodBalanceStats,
    cashFlowResult,
    cacheableFromPermanentValuationCache,
  } = args.valuations;
  const { assetLiabilityAccounts, allAccountGroups } =
    args.valuations.calculationContext;
  const { income, expenses, explicitGainLoss } = equityAggregation;
  const gainsLosses = moneySum([
    explicitGainLoss,
    holdingGainLossTotals.realizedGainLoss,
    holdingGainLossTotals.unrealizedGainLoss,
  ]);

  const roundedIncome = round2(income);
  const roundedExpenses = round2(expenses);
  const roundedGainsLosses = round2(gainsLosses);
  const roundedCashFlow = round2(cashFlowResult.cashFlow);
  const roundedSavings = round2(
    moneyAdd(roundedIncome, toMoney(roundedExpenses).neg()),
  );
  const roundedTotalReturn = round2(
    moneyAdd(roundedSavings, roundedGainsLosses),
  );
  const roundedAssets = round2(endOfPeriodBalanceStats.assets);
  const roundedLiabilities = round2(endOfPeriodBalanceStats.liabilities);
  const roundedNetWorth = round2(endOfPeriodBalanceStats.netWorth);
  const netWorthAmountByAccountId = buildNetWorthHistoryScopeAmountMap({
    accounts: assetLiabilityAccounts,
    convertedBalanceByAccountId:
      endOfPeriodBalanceStats.convertedBalanceByAccountId,
  });
  const categoryActivity = args.metricScopeFilter?.breakdown
    ? args.valuations.activity
    : activity;
  const skipped =
    categoryActivity && Array.from(categoryActivity.skippedCategories.values());
  const cashFlowScopeOptions = buildHistoryScopeOptions({
    annualActivity: activity && Array.from(activity.skippedCash.values()),
    amountByAccountId: cashFlowResult.cashFlowAmountByAccountId,
    allAccountGroups,
  });
  const incomeScopeOptions = buildHistoryScopeOptions({
    annualActivity: skipped?.filter((a) => a.equityAccountSubtype === "INCOME"),
    amountByAccountId: equityAggregation.incomeAmountByAccountId,
    allAccountGroups,
  });
  const expenseScopeOptions = buildHistoryScopeOptions({
    annualActivity: skipped?.filter(
      (a) => a.equityAccountSubtype === "EXPENSE",
    ),
    amountByAccountId: equityAggregation.expenseAmountByAccountId,
    allAccountGroups,
  });
  const netWorthScopeOptions = buildNetWorthHistoryScopeOptions({
    accounts: assetLiabilityAccounts.filter((account) =>
      account.id.startsWith("virtual:"),
    ),
    groups: allAccountGroups.filter((group) => group.id.startsWith("virtual:")),
  });
  const hierarchies = gainHierarchies(
    baseData,
    args.valuations,
    !!args.annualReport,
  );
  const [assetClasses, accountStructure] = hierarchies;
  // A scope offered by an earlier month can have only missing quotes in
  // this month. Include those accounts for pricing, not for the picker.
  const pricing =
    !args.annualReport &&
    args.valuations.activity?.gains.gainsLosses.missing.size
      ? gainHierarchies(baseData, args.valuations, true)
      : hierarchies;
  const gainLossScopeOptions = [
    ...buildHistoryGainLossScopeOptions({
      hierarchy: accountStructure,
      grouping: "accountStructure",
    }),
    ...buildHistoryGainLossScopeOptions({
      hierarchy: assetClasses,
      grouping: "assetClass",
    }),
  ];
  const scopedMetricValue = resolveScopedMetricValue({
    metricScopeFilter: args.metricScopeFilter,
    amountByMetric: {
      income: equityAggregation.incomeAmountByAccountId,
      cashFlow: cashFlowResult.cashFlowAmountByAccountId,
      expenses: equityAggregation.expenseAmountByAccountId,
      netWorth: netWorthAmountByAccountId,
    },
    gainsLossesHierarchy: assetClasses,
    accountStructureGainsLossesHierarchy: accountStructure,
    allAccountGroups,
  });

  return {
    metrics: {
      ...(args.metricScopeFilter?.breakdown && {
        children: historyChildren(
          args.valuations,
          args.metricScopeFilter,
          args.metricScopeFilter.metric === "income"
            ? incomeScopeOptions
            : expenseScopeOptions,
        ),
      }),
      incomplete: args.valuations.incomplete,
      valuation: annualValuation(args.valuations, args.metricScopeFilter, [
        ...pricing,
      ]),
      totalReturn: roundedTotalReturn,
      savings: roundedSavings,
      cashFlow: roundedCashFlow,
      income: roundedIncome,
      expenses: roundedExpenses,
      gainsLosses: roundedGainsLosses,
      assets: roundedAssets,
      liabilities: roundedLiabilities,
      netWorth: roundedNetWorth,
      scopeOptions: {
        cashFlow: cashFlowScopeOptions,
        income: incomeScopeOptions,
        expenses: expenseScopeOptions,
        gainsLosses: gainLossScopeOptions,
        netWorth: netWorthScopeOptions,
      },
      scopedMetricValue,
    } satisfies PeriodHistoryPointMetrics,
    cacheableFromPermanentValuationCache,
  };
}
