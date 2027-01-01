import {
  createFlowActivity,
  recordSkippedCash,
} from "../overview/flow-valuation";
import { getEffectivePeriodStart } from "../period-selection";
import { recordHistorySource } from "../../history-performance.server";
import { computeEndOfPeriodBalanceStatsWithConvertedBalances } from "../period-balance-stats";
import {
  convertBookingValueToReferenceDetails,
  getUnitToReferenceExchangeRateDetails,
} from "../../valuation/reference-conversion.server";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import { computePeriodHoldingGainLoss } from "../holdings/period-holding-gain-loss.server";
import { processPeriodEquityBookingsFromBaseData } from "../overview/period-equity-bookings";
import { createPeriodOverviewEquityAggregation } from "../overview/period-overview-aggregation";
import { preparePeriodCalculationContext } from "../period-calculation-context";
import type { GainLossContributionAccumulator } from "../breakdown/period-gains-losses-contributions";
import { computePeriodCashFlow } from "../overview/period-cash-flow";
import type { ValuationRateSource } from "../../valuation/types";
import type { HistoryValuationContext } from "./period-history-point-metrics-types";
import type { DecimalValuationRateLookupResult as ValuationRateLookupResult } from "../../valuation/types";

const TRANSFER_CLEARING_TRANSACTIONS_BATCH_SIZE = 200;

function isPermanentValuationSource(source: ValuationRateSource): boolean {
  return source === "identity" || source === "timeSeries";
}

// A quote continuation can interrupt one calculation while its siblings
// are still reading Redis. Drain those lookups before closing the request.
async function settleValuations<T extends readonly unknown[]>(
  tasks: readonly [...T],
  lookups: HistoryValuationContext["exchangeRateByKey"],
) {
  try {
    return await Promise.all(tasks);
  } catch (error) {
    await Promise.allSettled(tasks);
    await Promise.allSettled(lookups.values());
    throw error;
  }
}

export async function loadHistoryPointValuations(args: {
  baseData: PeriodBaseData;
  includeValuation?: boolean;
  valuationContext?: HistoryValuationContext;
}) {
  const { baseData } = args;
  const selection = baseData.selection;
  const activity = args.includeValuation ? createFlowActivity() : undefined;
  const referenceCurrency = baseData.referenceCurrency;
  const exchangeRateByKey =
    args.valuationContext?.exchangeRateByKey ??
    new Map<string, Promise<ValuationRateLookupResult>>();
  let cacheableFromPermanentValuationCache = true;
  const markValuationSource = (source: ValuationRateSource) => {
    recordHistorySource(source);
    if (!isPermanentValuationSource(source)) {
      cacheableFromPermanentValuationCache = false;
    }
  };
  const equityAggregation = createPeriodOverviewEquityAggregation();
  const gainsLossesContributionByKey = new Map<
    string,
    GainLossContributionAccumulator
  >();

  const equityTotals = await processPeriodEquityBookingsFromBaseData({
    equityBookings: baseData.equityBookings,
    activity,
    explicitCounterparts: baseData.explicitCounterparts,
    equityAggregation,
    gainsLossesContributionByKey,
    convertBookingToReference: async (booking) => {
      const result = await convertBookingValueToReferenceDetails({
        ...booking,
        referenceCurrency,
        exchangeRateByKey,
      });
      markValuationSource(result.source);
      return result.value;
    },
  });

  const calculationContext = preparePeriodCalculationContext(baseData);
  const {
    transferClearingHoldingAccounts,
    assetLiabilityAccountNameById,
    assetLiabilityAccounts,
    endOfPeriodRawBalanceByAccountId,
  } = calculationContext;

  const [holdingGainLossTotals, endOfPeriodBalanceStats, cashFlowResult] =
    await settleValuations(
      [
        computePeriodHoldingGainLoss({
          periodStart: getEffectivePeriodStart(selection),
          periodEndExclusive: selection.queryEndExclusive,
          periodEnd: selection.to,
          initialHoldingDate: selection.initialHoldingDate,
          referenceCurrency,
          transferClearingBatchSize: TRANSFER_CLEARING_TRANSACTIONS_BATCH_SIZE,
          holdingAccounts: baseData.holdingAccountsResolved,
          onGainActivity: activity?.recordGain,
          transferClearingHoldingAccounts,
          transferClearingUnitBuckets: baseData.transferClearingUnitBuckets,
          assetLiabilityAccountNameById,
          gainsLossesContributionByKey,
          resolveRate: async (input) => {
            const result = await getUnitToReferenceExchangeRateDetails({
              ...input,
              referenceCurrency,
              exchangeRateByKey,
            });
            markValuationSource(result.source);
            return result.rate;
          },
          convertBookingToReference: async (booking) => {
            const result = await convertBookingValueToReferenceDetails({
              ...booking,
              referenceCurrency,
              exchangeRateByKey,
            });
            markValuationSource(result.source);
            return result.value;
          },
          initialHoldingBalances: baseData.initialHoldingBalances,
          holdingTransactions: baseData.holdingTransactions,
          executionResidualTransactions: baseData.executionResidualTransactions,
        }),
        computeEndOfPeriodBalanceStatsWithConvertedBalances({
          accounts: assetLiabilityAccounts,
          rawBalanceByAccountId: endOfPeriodRawBalanceByAccountId,
          periodEnd: selection.to,
          referenceCurrency,
          convertBalanceToReference: async (input) => {
            const result = await convertBookingValueToReferenceDetails({
              ...input,
              exchangeRateByKey,
            });
            markValuationSource(result.source);
            return result.value;
          },
        }),
        computePeriodCashFlow({
          transactions: baseData.cashFlowTransactions,
          onActivity: activity
            ? ({ unpriced }) =>
                recordSkippedCash(
                  activity,
                  unpriced,
                  selection.from,
                  selection.queryEndExclusive,
                )
            : undefined,
          periodStart: selection.from,
          periodEndExclusive: selection.queryEndExclusive,
          convertBookingToReference: async (booking) => {
            const result = await convertBookingValueToReferenceDetails({
              ...booking,
              referenceCurrency,
              exchangeRateByKey,
            });
            markValuationSource(result.source);
            return result.value;
          },
        }),
      ],
      exchangeRateByKey,
    );

  const flows =
    equityTotals.skippedCount > 0 ||
    holdingGainLossTotals.skippedCount > 0 ||
    cashFlowResult.skippedCount > 0 ||
    !!activity?.gains.gainsLosses.missing.size;
  const balances = endOfPeriodBalanceStats.skippedCount > 0;
  return {
    activity,
    incomplete: flows || balances ? { flows, balances } : undefined,
    equityAggregation,
    gainsLossesContributionByKey,
    calculationContext,
    holdingGainLossTotals,
    endOfPeriodBalanceStats,
    cashFlowResult,
    cacheableFromPermanentValuationCache:
      cacheableFromPermanentValuationCache && !flows && !balances,
  };
}
export type HistoryPointValuations = Awaited<
  ReturnType<typeof loadHistoryPointValuations>
>;
