import { EquityAccountSubtype } from "../../../.prisma-client/enums";
import {
  readPeriodCommonInputs,
  verifyPeriodRevision,
  type PeriodCommonInputs,
} from "./period-common-inputs.server";
import { prisma } from "../../../prisma.server";
import { addUtcDays } from "../../../shared/date";
import { toMoney } from "../../../shared/money";
import { normalizePeriodValue } from "../../../shared/reporting/period";
import {
  getPeriodEndExclusive,
  resolvePeriodSelection,
} from "../period-selection";
import { resolveExplicitCounterpartNonEquityAccounts } from "./period-base-data-explicit-counterparts.server";

import { loadTransferClearingUnitBuckets } from "../transfer-clearing/period-transfer-clearing.server";
import {
  loadPeriodCashFlowTransactionsRaw,
  loadPeriodEquityBookingsRaw,
  loadPeriodExecutionResidualTransactionsRaw,
  loadPeriodHoldingTransactionsRaw,
} from "./period-base-data-queries.server";
import type { PeriodBaseData } from "./period-base-data-types";
import type { PeriodReadClient } from "./period-read-client";

export type { PeriodBaseData };

type PeriodBaseDataInput = {
  accountBookId: string;
  period?: unknown;
  commonInputs?: PeriodCommonInputs;
};

export type PeriodBaseDataSnapshot = {
  data: PeriodBaseData;
  revision: string;
};

export async function loadPeriodBaseDataUncached(
  args: PeriodBaseDataInput,
): Promise<PeriodBaseData> {
  return (await loadPeriodBaseDataSnapshot(args)).data;
}

/** Only database loading runs here; calculations and external I/O run afterward. */
export async function loadPeriodBaseDataSnapshot(
  args: PeriodBaseDataInput,
): Promise<PeriodBaseDataSnapshot> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return loadPeriodBaseDataFromClient(args, tx);
    },
    {
      isolationLevel: "RepeatableRead",
      timeout: 30_000,
    },
  );
}

async function loadPeriodBaseDataFromClient(
  args: PeriodBaseDataInput,
  db: PeriodReadClient,
): Promise<PeriodBaseDataSnapshot> {
  const periodValue = normalizePeriodValue(args.period);

  if (args.commonInputs) {
    if (args.accountBookId !== args.commonInputs.accountBookId)
      throw new Error("Period inputs belong to another book.");
    await verifyPeriodRevision(
      db,
      args.accountBookId,
      args.commonInputs.revision,
    );
  }
  const {
    revision,
    referenceCurrency,
    accountBookStartDate,
    assetClasses,
    allAccountGroups,
    baseAssetLiabilityAccounts,
    holdingAccountsResolved,
    assetLiabilityAccountIds,
    holdingAccountIds,
    cashAccountIds,
    openingBalanceAccountIds,
    incomeExpenseAccountIds,
    excludedExecutionAccountIds,
    equityAccountIds,
    equityAccountById,
  } =
    args.commonInputs ?? (await readPeriodCommonInputs(db, args.accountBookId));
  const selection = resolvePeriodSelection({
    periodValue,
    now: new Date(),
    firstBookingDate: accountBookStartDate,
  });
  const queryEndExclusive = getPeriodEndExclusive(selection.to);
  const queryStart = selection.from;
  const initialHoldingDate = addUtcDays(queryStart, -1);
  const isBeforeAccountBookStart = selection.to < accountBookStartDate;

  const [endOfPeriodRawBalancesGrouped, transferClearingUnitBuckets] =
    await Promise.all([
      assetLiabilityAccountIds.length > 0
        ? db.booking.groupBy({
            by: ["accountId"],
            where: {
              accountBookId: args.accountBookId,
              accountId: { in: assetLiabilityAccountIds },
              date: { lt: queryEndExclusive },
            },
            _sum: { value: true },
          })
        : Promise.resolve([]),
      loadTransferClearingUnitBuckets(
        {
          accountBookId: args.accountBookId,
          periodEndExclusive: queryEndExclusive,
          referenceCurrency,
        },
        db,
      ),
    ]);

  const [
    equityBookings,
    initialHoldingBalancesGrouped,
    holdingTransactions,
    cashFlowTransactions,
    executionResidualTransactions,
  ] = await Promise.all([
    isBeforeAccountBookStart
      ? Promise.resolve([])
      : loadPeriodEquityBookingsRaw(
          {
            accountBookId: args.accountBookId,
            queryStart,
            queryEndExclusive,
            equityAccountById,
            equityAccountIds,
          },
          db,
        ),
    isBeforeAccountBookStart || holdingAccountIds.length === 0
      ? Promise.resolve([])
      : db.booking.groupBy({
          by: ["accountId"],
          where: {
            accountBookId: args.accountBookId,
            accountId: { in: holdingAccountIds },
            date: { lt: queryStart },
          },
          _sum: { value: true },
        }),
    isBeforeAccountBookStart
      ? Promise.resolve([])
      : loadPeriodHoldingTransactionsRaw(
          {
            accountBookId: args.accountBookId,
            holdingAccountIds,
            openingBalanceAccountIds,
            queryStart,
            queryEndExclusive,
          },
          db,
        ),
    isBeforeAccountBookStart
      ? Promise.resolve([])
      : loadPeriodCashFlowTransactionsRaw(
          {
            accountBookId: args.accountBookId,
            cashAccountIds,
            openingBalanceAccountIds,
            queryStart,
            queryEndExclusive,
          },
          db,
        ),
    isBeforeAccountBookStart
      ? Promise.resolve([])
      : loadPeriodExecutionResidualTransactionsRaw(
          {
            accountBookId: args.accountBookId,
            periodStart: queryStart,
            periodEndExclusive: queryEndExclusive,
            incomeExpenseAccountIds,
            excludedAccountIds: excludedExecutionAccountIds,
          },
          db,
        ),
  ]);

  const explicitTransactionIds = Array.from(
    new Set(
      equityBookings
        .filter(
          (booking) =>
            booking.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS,
        )
        .map((booking) => booking.transactionId),
    ),
  );

  const explicitCounterpartByTransactionId = new Map<
    string,
    { id: string; name: string }
  >();
  if (explicitTransactionIds.length > 0) {
    await resolveExplicitCounterpartNonEquityAccounts(
      {
        accountBookId: args.accountBookId,
        explicitTransactionIds,
        byTransactionId: explicitCounterpartByTransactionId,
      },
      db,
    );
  }

  return {
    revision,
    data: {
      accountBookId: args.accountBookId,
      periodValue,
      referenceCurrency,
      selection: {
        periodValue: selection.periodValue,
        label: selection.label,
        periodSpecifier: selection.periodSpecifier,
        granularity: selection.granularity,
        year: selection.year,
        month: selection.month,
        from: selection.from,
        to: selection.to,
        queryEndExclusive,
        initialHoldingDate,
        isBeforeAccountBookStart,
        minPeriodDate: accountBookStartDate,
      },
      allAccountGroups,
      baseAssetLiabilityAccounts,
      assetClasses,
      holdingAccountsResolved,
      endOfPeriodRawBalances: endOfPeriodRawBalancesGrouped.map((row) => ({
        accountId: row.accountId,
        rawBalance: toMoney(row._sum.value ?? toMoney(0)),
      })),
      transferClearingUnitBuckets,
      equityBookings,
      explicitCounterparts: Array.from(
        explicitCounterpartByTransactionId.entries(),
      ).map(([transactionId, counterpart]) => ({
        transactionId,
        accountId: counterpart.id,
        accountName: counterpart.name,
      })),
      initialHoldingBalances: initialHoldingBalancesGrouped.map((row) => ({
        accountId: row.accountId,
        rawBalance: toMoney(row._sum.value ?? toMoney(0)),
      })),
      holdingTransactions,
      cashFlowTransactions,
      executionResidualTransactions,
      hasCashAccounts: cashAccountIds.length > 0,
    },
  };
}
