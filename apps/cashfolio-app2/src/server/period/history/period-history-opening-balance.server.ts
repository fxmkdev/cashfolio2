import { toMoney, type Money } from "../../../shared/money";
import { AccountType } from "../../../.prisma-client/enums";
import { prisma } from "../../../prisma.server";
import {
  getOpeningBalancesBookingDate,
  startOfUtcDay,
} from "../../../shared/date";

import { computeEndOfPeriodBalanceStatsWithConvertedBalances } from "../period-balance-stats";
import { round2 } from "../period-helpers";
import type { DecimalValuationRateLookupResult } from "../../valuation/types";
import { recordHistorySource } from "../../history-performance.server";
import { convertBookingValueToReferenceDetails } from "../../valuation/reference-conversion.server";
import {
  buildTransferClearingVirtualHierarchy,
  loadTransferClearingUnitBuckets,
} from "../transfer-clearing/period-transfer-clearing.server";
import {
  buildNetWorthHistoryScopeAmountMap,
  resolveScopedMetricValue,
  type HistoryMetricScopeFilter,
} from "./period-history-scopes.server";

export type HistoryOpeningBalancePoint = {
  date: string;
  label: string;
  assets: Money;
  liabilities: Money;
  netWorth: Money;
  scopedMetricValue?: Money;
};

export async function loadHistoryOpeningBalancePoint(args: {
  accountBookId: string;
  accountBookStartDate: Date;
  referenceCurrency: string;
  metricScopeFilter?: HistoryMetricScopeFilter;
  onUncacheable?: () => void;
}): Promise<HistoryOpeningBalancePoint> {
  const accountBookStartDate = startOfUtcDay(args.accountBookStartDate);
  const openingBalanceDate =
    getOpeningBalancesBookingDate(accountBookStartDate);

  const [baseAssetLiabilityAccounts, accountGroups] = await Promise.all([
    prisma.account.findMany({
      where: {
        accountBookId: args.accountBookId,
        type: {
          in: [AccountType.BALANCE],
        },
      },
      select: {
        id: true,
        name: true,
        groupId: true,
        type: true,
        unit: true,
        currency: true,
        cryptocurrency: true,
        symbol: true,
        tradeCurrency: true,
      },
    }),
    prisma.accountGroup.findMany({
      where: { accountBookId: args.accountBookId },
      select: {
        id: true,
        name: true,
        parentGroupId: true,
      },
    }),
  ]);
  const baseAssetLiabilityAccountIds = baseAssetLiabilityAccounts.map(
    (account) => account.id,
  );
  const endOfPeriodRawBalancesGrouped =
    baseAssetLiabilityAccountIds.length > 0
      ? await prisma.booking.groupBy({
          by: ["accountId"],
          where: {
            accountBookId: args.accountBookId,
            accountId: { in: baseAssetLiabilityAccountIds },
            date: {
              lt: accountBookStartDate,
            },
          },
          _sum: {
            value: true,
          },
        })
      : [];

  const transferClearingUnitBuckets = await loadTransferClearingUnitBuckets({
    accountBookId: args.accountBookId,
    periodEndExclusive: accountBookStartDate,
    referenceCurrency: args.referenceCurrency,
  });

  const endOfPeriodRawBalanceByAccountId = new Map(
    endOfPeriodRawBalancesGrouped.map((balance) => [
      balance.accountId,
      toMoney(balance._sum.value ?? toMoney(0)),
    ]),
  );

  const { virtualGroups, virtualAccounts, rawBalanceByVirtualAccountId } =
    buildTransferClearingVirtualHierarchy({
      unitBuckets: transferClearingUnitBuckets,
    });

  for (const [accountId, rawBalance] of rawBalanceByVirtualAccountId) {
    endOfPeriodRawBalanceByAccountId.set(accountId, toMoney(rawBalance));
  }

  const exchangeRateByKey = new Map<
    string,
    Promise<DecimalValuationRateLookupResult>
  >();
  const openingBalanceStats =
    await computeEndOfPeriodBalanceStatsWithConvertedBalances({
      accounts: [...baseAssetLiabilityAccounts, ...virtualAccounts],
      rawBalanceByAccountId: endOfPeriodRawBalanceByAccountId,
      periodEnd: openingBalanceDate,
      referenceCurrency: args.referenceCurrency,
      convertBalanceToReference: async (input) => {
        const { value, source } = await convertBookingValueToReferenceDetails({
          ...input,
          exchangeRateByKey,
        });
        recordHistorySource(source);
        if (source !== "identity" && source !== "timeSeries")
          args.onUncacheable?.();
        return value;
      },
    });
  if (openingBalanceStats.skippedCount) args.onUncacheable?.();
  const netWorthAmountByAccountId = buildNetWorthHistoryScopeAmountMap({
    accounts: [...baseAssetLiabilityAccounts, ...virtualAccounts],
    convertedBalanceByAccountId:
      openingBalanceStats.convertedBalanceByAccountId,
  });
  const scopedMetricValue = resolveScopedMetricValue({
    metricScopeFilter: args.metricScopeFilter,
    amountByMetric: {
      income: new Map(),
      expenses: new Map(),
      netWorth: netWorthAmountByAccountId,
    },
    allAccountGroups: [...accountGroups, ...virtualGroups],
  });

  return {
    date: openingBalanceDate.toISOString(),
    label: "Opening Balance",
    assets: round2(openingBalanceStats.assets),
    liabilities: round2(openingBalanceStats.liabilities),
    netWorth: round2(openingBalanceStats.netWorth),
    ...(scopedMetricValue == null
      ? {}
      : { scopedMetricValue: round2(scopedMetricValue) }),
  };
}
