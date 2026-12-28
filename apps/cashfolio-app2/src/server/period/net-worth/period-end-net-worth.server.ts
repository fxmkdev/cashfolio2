import { type Money } from "../../../shared/money";
import { convertBookingValueToReference } from "../../valuation/reference-conversion.server";
import {
  computeEndOfPeriodBalanceStatsWithConvertedBalances,
  type EndOfPeriodBalanceAccount,
} from "../period-balance-stats";

import { getOrLoadPeriodBaseData } from "../cache/period-base-data-cache.server";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import { buildTransferClearingVirtualHierarchy } from "../transfer-clearing/period-transfer-clearing.server";

export async function loadPeriodEndNetWorth(args: {
  accountBookId: string;
  period?: unknown;
  baseData?: PeriodBaseData;
}) {
  const baseData =
    args.baseData ??
    (await getOrLoadPeriodBaseData({
      accountBookId: args.accountBookId,
      period: args.period,
    }));

  const endOfPeriodRawBalanceByAccountId = new Map(
    baseData.endOfPeriodRawBalances.map((balance) => [
      balance.accountId,
      balance.rawBalance,
    ]),
  );

  const {
    virtualAccounts: transferClearingVirtualAccounts,
    rawBalanceByVirtualAccountId,
  } = buildTransferClearingVirtualHierarchy({
    unitBuckets: baseData.transferClearingUnitBuckets,
  });

  for (const [accountId, rawBalance] of rawBalanceByVirtualAccountId) {
    endOfPeriodRawBalanceByAccountId.set(accountId, rawBalance);
  }

  const assetLiabilityAccounts: EndOfPeriodBalanceAccount[] = [
    ...baseData.baseAssetLiabilityAccounts,
    ...transferClearingVirtualAccounts,
  ];

  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  const endOfPeriodBalanceStats =
    await computeEndOfPeriodBalanceStatsWithConvertedBalances({
      accounts: assetLiabilityAccounts,
      rawBalanceByAccountId: endOfPeriodRawBalanceByAccountId,
      periodEnd: baseData.selection.to,
      referenceCurrency: baseData.referenceCurrency,
      convertBalanceToReference: async (input) =>
        convertBookingValueToReference({
          ...input,
          exchangeRateByKey,
        }),
    });

  return {
    selectedPeriodValue: baseData.selection.periodValue,
    endOfPeriodNetWorth: endOfPeriodBalanceStats.netWorth,
    skippedCount: endOfPeriodBalanceStats.skippedCount,
  };
}
