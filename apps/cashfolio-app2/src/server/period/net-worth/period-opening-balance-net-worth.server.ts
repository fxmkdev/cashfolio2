import { toMoney, type Money } from "../../../shared/money";
import { AccountType } from "../../../.prisma-client/enums";
import { prisma } from "../../../prisma.server";
import { addUtcDays, startOfUtcDay } from "../../../shared/date";

import { normalizePeriodValue } from "../../../shared/reporting/period";
import {
  computeEndOfPeriodBalanceStats,
  type EndOfPeriodBalanceAccount,
} from "../period-balance-stats";
import { convertBookingValueToReference } from "../../valuation/reference-conversion.server";

import { buildTransferClearingVirtualHierarchy } from "../transfer-clearing/period-transfer-clearing.server";
import { loadTransferClearingUnitBuckets } from "../transfer-clearing/period-transfer-clearing-buckets.server";
import {
  getEffectivePeriodStart,
  resolvePeriodSelection,
} from "../period-selection";

async function loadAssetLiabilityAccounts(args: {
  accountBookId: string;
}): Promise<EndOfPeriodBalanceAccount[]> {
  return prisma.account.findMany({
    where: {
      accountBookId: args.accountBookId,
      type: {
        in: [AccountType.BALANCE],
      },
    },
    select: {
      id: true,
      type: true,
      unit: true,
      currency: true,
      cryptocurrency: true,
      symbol: true,
      tradeCurrency: true,
    },
  });
}

async function loadRawBalanceByAccountIdBeforePeriodStart(args: {
  accountBookId: string;
  periodStart: Date;
  accounts: EndOfPeriodBalanceAccount[];
}): Promise<Map<string, Money>> {
  const rawBalanceByAccountId = new Map<string, Money>();
  if (args.accounts.length === 0) {
    return rawBalanceByAccountId;
  }

  const groupedBalances = await prisma.booking.groupBy({
    by: ["accountId"],
    where: {
      accountBookId: args.accountBookId,
      accountId: {
        in: args.accounts.map((account) => account.id),
      },
      date: {
        lt: args.periodStart,
      },
    },
    _sum: {
      value: true,
    },
  });

  for (const groupedBalance of groupedBalances) {
    rawBalanceByAccountId.set(
      groupedBalance.accountId,
      toMoney(groupedBalance._sum.value ?? toMoney(0)),
    );
  }

  return rawBalanceByAccountId;
}

async function loadTransferClearingOpeningBaseline(args: {
  accountBookId: string;
  periodStart: Date;
  referenceCurrency: string;
}) {
  const transferClearingUnitBuckets = await loadTransferClearingUnitBuckets({
    accountBookId: args.accountBookId,
    periodEndExclusive: args.periodStart,
    referenceCurrency: args.referenceCurrency,
  });

  return buildTransferClearingVirtualHierarchy({
    unitBuckets: transferClearingUnitBuckets,
  });
}

export async function loadOpeningBalanceNetWorthForPeriod(args: {
  accountBookId: string;
  period?: unknown;
}) {
  const normalizedPeriodValue = normalizePeriodValue(args.period);

  const accountBook = await prisma.accountBook.findUniqueOrThrow({
    where: {
      id: args.accountBookId,
    },
    select: {
      referenceCurrency: true,
      startDate: true,
    },
  });

  const accountBookStartDate = startOfUtcDay(accountBook.startDate);
  const referenceCurrency = accountBook.referenceCurrency.toUpperCase();
  const selection = resolvePeriodSelection({
    periodValue: normalizedPeriodValue,
    now: new Date(),
    firstBookingDate: accountBookStartDate,
  });
  const periodStart = getEffectivePeriodStart({
    ...selection,
    minPeriodDate: accountBookStartDate,
  });
  const conversionDate = addUtcDays(periodStart, -1);

  const accounts = await loadAssetLiabilityAccounts({
    accountBookId: args.accountBookId,
  });
  const rawBalanceByAccountId =
    await loadRawBalanceByAccountIdBeforePeriodStart({
      accountBookId: args.accountBookId,
      periodStart,
      accounts,
    });

  const {
    virtualAccounts: transferClearingVirtualAccounts,
    rawBalanceByVirtualAccountId,
  } = await loadTransferClearingOpeningBaseline({
    accountBookId: args.accountBookId,
    periodStart,
    referenceCurrency,
  });
  for (const [accountId, rawBalance] of rawBalanceByVirtualAccountId) {
    rawBalanceByAccountId.set(accountId, rawBalance);
  }

  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  const balanceStats = await computeEndOfPeriodBalanceStats({
    accounts: [...accounts, ...transferClearingVirtualAccounts],
    rawBalanceByAccountId,
    periodEnd: conversionDate,
    referenceCurrency,
    convertBalanceToReference: (input) =>
      convertBookingValueToReference({
        ...input,
        exchangeRateByKey,
      }),
  });

  return {
    openingBalanceNetWorth: balanceStats.netWorth,
    skippedCount: balanceStats.skippedCount,
    periodStart: periodStart.toISOString(),
  };
}
