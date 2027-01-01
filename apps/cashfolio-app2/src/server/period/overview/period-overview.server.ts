import {
  getEffectivePeriodStart,
  tracksFlowValuation,
} from "../period-selection";
import { toNumericMoney } from "../../money-boundary";
import { buildFundsReport } from "../flow-of-funds/report";
import { scopeState, addSource, skipSource } from "../flow-of-funds/hierarchy";
import type { Collect } from "../flow-of-funds/contributions";
import type { CashActivity } from "./period-cash-flow";
import { buildGainLossAccountAttribution } from "../breakdown/period-gain-loss-attribution";
import { toMoney, type Money, moneyAdd } from "../../../shared/money";
import { startOfUtcDay } from "../../../shared/date";

import {
  convertBookingValueToReference,
  getUnitToReferenceExchangeRate,
} from "../../valuation/reference-conversion.server";
import { computeEndOfPeriodBalanceStatsWithConvertedBalances } from "../period-balance-stats";
import { getOrLoadPeriodBaseData } from "../cache/period-base-data-cache.server";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import { computePeriodHoldingGainLoss } from "../holdings/period-holding-gain-loss.server";
import { createPeriodOverviewEquityAggregation } from "./period-overview-aggregation";
import { processPeriodEquityBookingsFromBaseData } from "./period-equity-bookings";
import { type GainLossContributionAccumulator } from "../breakdown/period-gains-losses-contributions";
import {
  preparePeriodCalculationContext,
  prepareGainLossStructure,
} from "../period-calculation-context";
import {
  createFlowActivity,
  gainDisplayContributions,
  recordSkippedCash,
} from "./flow-valuation";
import { buildDecimalPeriodOverview } from "./period-overview-response";
import { computePeriodCashFlow } from "./period-cash-flow";
import type { BreakdownHierarchyAccumulatorItem } from "../breakdown/period-breakdown-state";
import type { UserLocale } from "../../../user-locale";

const TRANSFER_CLEARING_TRANSACTIONS_BATCH_SIZE = 200;

export async function loadPeriodOverview(args: {
  accountBookId: string;
  period?: unknown;
  baseData?: PeriodBaseData;
  collect?: Collect;
  locale?: UserLocale;
}) {
  const currentDay = startOfUtcDay(new Date());
  const snapshot =
    args.baseData ??
    (await getOrLoadPeriodBaseData({
      accountBookId: args.accountBookId,
      period: args.period,
      includeFlow: true,
      now: currentDay,
    }));

  // Opening postings predate the book. A lifetime with no completed days
  // or years has neither endpoint to value, even on a warm snapshot.
  const { multiYear } = snapshot.selection;
  const baseData: PeriodBaseData =
    multiYear?.lifetime && !multiYear.yearCount
      ? {
          ...snapshot,
          baseAssetLiabilityAccounts: [],
          transferClearingUnitBuckets: [],
          flowOpening: snapshot.flowOpening && {
            revision: snapshot.flowOpening.revision,
            balances: [],
            clearing: [],
          },
        }
      : snapshot;

  const referenceCurrency = baseData.referenceCurrency;
  const selection = baseData.selection;
  const minPeriodDate = selection.minPeriodDate;
  const queryStart = selection.from;
  const queryEndExclusive = selection.queryEndExclusive;
  const initialHoldingDate = selection.initialHoldingDate;
  const isBeforeAccountBookStart = selection.isBeforeAccountBookStart;

  const {
    assetLiabilityAccountNameById,
    endOfPeriodRawBalanceByAccountId,
    transferClearingHoldingAccounts,
    groupById,
    assetLiabilityAccounts,
  } = preparePeriodCalculationContext(baseData);

  const track = tracksFlowValuation(selection, minPeriodDate);
  // History also synthesizes a Yearly point for partial reports without averages.
  const trackHistory = selection.granularity !== "month";
  const all = scopeState(track);
  const activities: CashActivity[] = [];
  let cashSkipped = 0;
  let bookingsCount = 0;
  let convertedBookingsCount = 0;
  let skippedBookingsCount = 0;
  const activity = createFlowActivity();

  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  const equityAggregation = createPeriodOverviewEquityAggregation();
  const gainsLossesContributionByKey = new Map<
    string,
    GainLossContributionAccumulator
  >();

  let realizedGainLoss: Money = toMoney(0);
  let unrealizedGainLoss: Money = toMoney(0);
  let cashFlow: Money = toMoney(0);
  let cashFlowAmountByAccountId = new Map<
    string,
    BreakdownHierarchyAccumulatorItem
  >();

  if (!isBeforeAccountBookStart) {
    const equityBookingTotals = await processPeriodEquityBookingsFromBaseData({
      equityBookings: baseData.equityBookings,
      activity,
      onSkippedFlow: (b) =>
        skipSource(all, b.value.neg(), {
          id: b.accountId,
          name: b.accountName,
          groupId: b.accountGroupId,
        }),
      onFlow: (b, amount) => {
        addSource(
          all,
          { id: b.accountId, name: b.accountName, groupId: b.accountGroupId },
          amount,
        );
        args.collect?.({
          scope: "all",
          kind: "source",
          accountId: b.accountId,
          transactionId: b.transactionId,
          date: b.date,
          amount,
          description: b.transactionDescription ?? b.description,
        });
      },
      explicitCounterparts: baseData.explicitCounterparts,
      equityAggregation,
      gainsLossesContributionByKey,
      convertBookingToReference: (booking) =>
        convertBookingValueToReference({
          ...booking,
          referenceCurrency,
          exchangeRateByKey,
        }),
    });
    bookingsCount += equityBookingTotals.bookingsCount;
    convertedBookingsCount += equityBookingTotals.convertedCount;
    skippedBookingsCount += equityBookingTotals.skippedCount;

    const holdingGainLossTotals = await computePeriodHoldingGainLoss({
      periodStart: getEffectivePeriodStart(selection),
      onGainActivity: trackHistory ? activity.recordGain : undefined,
      movements: track ? activity : undefined,
      periodEndExclusive: queryEndExclusive,
      periodEnd: selection.to,
      initialHoldingDate,
      referenceCurrency,
      transferClearingBatchSize: TRANSFER_CLEARING_TRANSACTIONS_BATCH_SIZE,
      holdingAccounts: baseData.holdingAccountsResolved,
      transferClearingHoldingAccounts,
      transferClearingUnitBuckets: baseData.transferClearingUnitBuckets,
      assetLiabilityAccountNameById,
      gainsLossesContributionByKey,
      resolveRate: (input) =>
        getUnitToReferenceExchangeRate({
          ...input,
          referenceCurrency,
          exchangeRateByKey,
        }),
      convertBookingToReference: (booking) =>
        convertBookingValueToReference({
          ...booking,
          referenceCurrency,
          exchangeRateByKey,
        }),
      initialHoldingBalances: baseData.initialHoldingBalances,
      holdingTransactions: baseData.holdingTransactions,
      executionResidualTransactions: baseData.executionResidualTransactions,
    });

    realizedGainLoss = moneyAdd(
      realizedGainLoss,
      holdingGainLossTotals.realizedGainLoss,
    );
    unrealizedGainLoss = moneyAdd(
      unrealizedGainLoss,
      holdingGainLossTotals.unrealizedGainLoss,
    );
    convertedBookingsCount += holdingGainLossTotals.convertedCount;
    skippedBookingsCount += holdingGainLossTotals.skippedCount;

    const cashFlowResult = await computePeriodCashFlow({
      transactions: baseData.cashFlowTransactions,
      onActivity: (a) => {
        activities.push(a);
        if (!trackHistory) return;
        recordSkippedCash(activity, a.unpriced, queryStart, queryEndExclusive);
      },
      periodStart: queryStart,
      periodEndExclusive: queryEndExclusive,
      convertBookingToReference: (booking) =>
        convertBookingValueToReference({
          ...booking,
          referenceCurrency,
          exchangeRateByKey,
        }),
    });
    cashSkipped = cashFlowResult.skippedCount;
    cashFlow = cashFlowResult.cashFlow;
    cashFlowAmountByAccountId = cashFlowResult.cashFlowAmountByAccountId;
    skippedBookingsCount += cashFlowResult.skippedCount;
  }

  const endOfPeriodBalanceStats =
    await computeEndOfPeriodBalanceStatsWithConvertedBalances({
      accounts: assetLiabilityAccounts,
      rawBalanceByAccountId: endOfPeriodRawBalanceByAccountId,
      periodEnd: selection.to,
      referenceCurrency,
      convertBalanceToReference: async (input) =>
        convertBookingValueToReference({
          ...input,
          exchangeRateByKey,
        }),
    });
  skippedBookingsCount += endOfPeriodBalanceStats.skippedCount;

  const overview = buildDecimalPeriodOverview({
    assetClasses: baseData.assetClasses,
    selection,
    minPeriodDate,
    currentDay,
    referenceCurrency,
    groupById,
    assetLiabilityAccounts,
    equityAggregation,
    activity,
    realizedGainLoss,
    unrealizedGainLoss,
    cashFlow,
    cashFlowAmountByAccountId,
    hasCashAccounts: baseData.hasCashAccounts,
    isBeforeAccountBookStart,
    endOfPeriodBalanceStats,
    bookingsCount,
    convertedBookingsCount,
    skippedBookingsCount,
    gainLossAccountAttributionById: buildGainLossAccountAttribution(baseData, [
      ...gainsLossesContributionByKey.values(),
    ]),
    gainsLossesContributions: Array.from(gainsLossesContributionByKey.values()),
    gainLossStructure: prepareGainLossStructure(baseData),
    locale: args.locale,
  });
  const flowOfFunds = await buildFundsReport({
    base: baseData,
    activity,
    all,
    activities,
    collect: args.collect,
    cashFlow,
    stats: overview.stats,
    skipped: skippedBookingsCount,
    cashSkipped,
    contributions: gainDisplayContributions(
      [...gainsLossesContributionByKey.values()],
      track ? activity : undefined,
    ),
    closing: endOfPeriodBalanceStats.convertedBalanceByAccountId,
    convert: (input) =>
      convertBookingValueToReference({ ...input, exchangeRateByKey }),
  });
  return {
    ...toNumericMoney(overview),
    // Compare independently loaded History batches with this exact report snapshot.
    bookRevision: baseData.flowOpening?.revision ?? null,
    flowOfFunds,
  };
}
