import { historyRevisionChanged } from "../history/history-revision.server";
import {
  AccountType,
  EquityAccountSubtype,
} from "../../../.prisma-client/enums";
import { prisma } from "../../../prisma.server";
import { addUtcDays, startOfUtcDay } from "../../../shared/date";
import { toMoney } from "../../../shared/money";
import { normalizePeriodValue } from "../../../shared/reporting/period";
import {
  assetClassSelection,
  withAssetClassId,
} from "../../classification-data.server";
import { filterConvertibleHoldingAccounts } from "../../holdings/events";
import {
  getPeriodEndExclusive,
  resolvePeriodSelection,
} from "../period-selection";
import { resolveExplicitCounterpartNonEquityAccounts } from "./period-base-data-explicit-counterparts.server";

import {
  loadHistoryClearingBuckets,
  loadTransferClearingUnitBuckets,
} from "../transfer-clearing/period-transfer-clearing.server";
import {
  loadPeriodCashFlowTransactionsRaw,
  loadPeriodEquityBookingsRaw,
  loadPeriodExecutionResidualTransactionsRaw,
  loadPeriodHoldingTransactionsRaw,
} from "./period-base-data-queries.server";
import type { PeriodBaseData } from "./period-base-data-types";
import type { Prisma } from "../../../.prisma-client/client";
import { loadHistoryBalances } from "./history-balances.server";
import { selectHistoryPeriodInputs } from "./history-period-inputs";
import { checkResourceBudget } from "../../resource-context.server";

export type { PeriodBaseData };

type PeriodBaseDataInput = {
  accountBookId: string;
  period?: unknown;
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
  const [snapshot] = await loadPeriodBaseDataSnapshots({
    accountBookId: args.accountBookId,
    periods: [normalizePeriodValue(args.period)],
  });
  return snapshot;
}

export const HISTORY_SNAPSHOT_LIMIT = 4;
const COUNTERPART_PAGE_SIZE = 1_000;

type PeriodRange = {
  accountBookId: string;
  periods: string[];
  expectedRevision?: string;
};

export async function loadPeriodBaseDataSnapshots(
  args: PeriodRange,
): Promise<PeriodBaseDataSnapshot[]> {
  if (!args.periods.length || args.periods.length > HISTORY_SNAPSHOT_LIMIT)
    throw new Error("Invalid period snapshot size.");
  checkResourceBudget();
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
  args: PeriodRange,
  db: Prisma.TransactionClient,
): Promise<PeriodBaseDataSnapshot[]> {
  const accountBook = await db.accountBook.findUniqueOrThrow({
    where: { id: args.accountBookId },
    select: {
      referenceCurrency: true,
      startDate: true,
      periodCacheRevision: true,
      classificationSchemes: {
        where: { id: "assetClass" },
        select: {
          nodes: {
            select: { id: true, name: true, parentId: true, sortOrder: true },
          },
        },
      },
    },
  });

  if (
    args.expectedRevision !== undefined &&
    accountBook.periodCacheRevision !== args.expectedRevision
  )
    historyRevisionChanged();
  const referenceCurrency = accountBook.referenceCurrency.toUpperCase();
  const [allAccountGroups, baseAssetLiabilityAccounts, allEquityAccounts] =
    await Promise.all([
      db.accountGroup.findMany({
        where: { accountBookId: args.accountBookId },
        select: {
          id: true,
          name: true,
          parentGroupId: true,
        },
      }),
      db.account.findMany({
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
          isCashAccount: true,
          classifications: assetClassSelection,
          trackingMethod: true,
        },
      }),
      db.account.findMany({
        where: {
          accountBookId: args.accountBookId,
          type: AccountType.EQUITY,
          equityAccountSubtype: {
            in: [
              EquityAccountSubtype.INCOME,
              EquityAccountSubtype.EXPENSE,
              EquityAccountSubtype.GAIN_LOSS,
              EquityAccountSubtype.OPENING_BALANCES,
            ],
          },
        },
        select: {
          id: true,
          name: true,
          groupId: true,
          equityAccountSubtype: true,
        },
      }),
    ]);

  const accountBookStartDate = startOfUtcDay(accountBook.startDate);
  const now = new Date();
  const selections = args.periods.map((periodValue) => {
    const selection = resolvePeriodSelection({
      periodValue,
      now,
      firstBookingDate: accountBookStartDate,
    });
    return {
      ...selection,
      queryEndExclusive: getPeriodEndExclusive(selection.to),
      initialHoldingDate: addUtcDays(selection.from, -1),
      isBeforeAccountBookStart: selection.to < accountBookStartDate,
      minPeriodDate: accountBookStartDate,
    };
  });
  for (let i = 1; i < selections.length; i++) {
    if (
      selections[i].from.getTime() !==
      selections[i - 1].queryEndExclusive.getTime()
    )
      throw new Error("Expected adjacent reporting periods.");
  }
  const { from: queryStart, isBeforeAccountBookStart } = selections[0];
  const { queryEndExclusive } = selections.at(-1)!;
  const holdingAccountsResolved = filterConvertibleHoldingAccounts(
    baseAssetLiabilityAccounts,
    referenceCurrency,
  );
  const assetLiabilityAccountIds = baseAssetLiabilityAccounts.map(
    (account) => account.id,
  );
  const holdingAccountIds = holdingAccountsResolved.map(
    (account) => account.id,
  );
  const cashAccountIds = baseAssetLiabilityAccounts
    .filter((account) => account.isCashAccount === true)
    .map((account) => account.id);
  // Resolve subtype filters once in this snapshot. Joining Account inside each
  // transaction-page exclusion can make PostgreSQL rescan the whole book for
  // every candidate when a newly inserted book has no planner statistics yet.
  const openingBalanceAccountIds = allEquityAccounts
    .filter(
      (account) =>
        account.equityAccountSubtype === EquityAccountSubtype.OPENING_BALANCES,
    )
    .map((account) => account.id);
  const equityAccounts = allEquityAccounts.filter(
    (account) =>
      account.equityAccountSubtype !== EquityAccountSubtype.OPENING_BALANCES,
  );
  const incomeExpenseAccountIds = equityAccounts
    .filter(
      (account) =>
        account.equityAccountSubtype === EquityAccountSubtype.INCOME ||
        account.equityAccountSubtype === EquityAccountSubtype.EXPENSE,
    )
    .map((account) => account.id);
  const excludedExecutionAccountIds = allEquityAccounts
    .filter(
      (account) =>
        account.equityAccountSubtype ===
          EquityAccountSubtype.OPENING_BALANCES ||
        account.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS,
    )
    .map((account) => account.id);
  const equityAccountIds = equityAccounts.map((account) => account.id);
  const equityAccountById = new Map(
    equityAccounts.map((account) => [account.id, account]),
  );

  const holdingIds = new Set(holdingAccountIds);
  const cashIds = new Set(cashAccountIds);
  const balances =
    selections.length > 1
      ? await loadHistoryBalances(
          db,
          args.accountBookId,
          assetLiabilityAccountIds,
          holdingIds,
          selections,
        )
      : [
          await loadSinglePeriodBalances(
            db,
            args.accountBookId,
            assetLiabilityAccountIds,
            holdingAccountIds,
            selections[0],
          ),
        ];
  const clearing =
    selections.length > 1
      ? await loadHistoryClearingBuckets(
          db,
          args.accountBookId,
          referenceCurrency,
          selections.map((s) => s.queryEndExclusive),
        )
      : [
          await loadTransferClearingUnitBuckets(
            {
              accountBookId: args.accountBookId,
              periodEndExclusive: selections[0].queryEndExclusive,
              referenceCurrency,
            },
            db,
          ),
        ];
  checkResourceBudget();
  const [
    equityBookings,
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
  for (
    let offset = 0;
    offset < explicitTransactionIds.length;
    offset += COUNTERPART_PAGE_SIZE
  ) {
    checkResourceBudget();
    await resolveExplicitCounterpartNonEquityAccounts(
      {
        accountBookId: args.accountBookId,
        explicitTransactionIds: explicitTransactionIds.slice(
          offset,
          offset + COUNTERPART_PAGE_SIZE,
        ),
        byTransactionId: explicitCounterpartByTransactionId,
      },
      db,
    );
  }

  const range = {
    equityBookings,
    explicitCounterparts: Array.from(
      explicitCounterpartByTransactionId,
      ([transactionId, counterpart]) => ({
        transactionId,
        accountId: counterpart.id,
        accountName: counterpart.name,
      }),
    ),
    holdingTransactions,
    cashFlowTransactions,
    executionResidualTransactions,
  };
  const metadata = {
    accountBookId: args.accountBookId,
    referenceCurrency,
    allAccountGroups,
    baseAssetLiabilityAccounts:
      baseAssetLiabilityAccounts.map(withAssetClassId),
    assetClasses: accountBook.classificationSchemes.flatMap(
      (scheme) => scheme.nodes,
    ),
    holdingAccountsResolved,
    hasCashAccounts: cashIds.size > 0,
  };
  return selections.map((selection, index) => ({
    revision: accountBook.periodCacheRevision,
    data: {
      ...metadata,
      periodValue: args.periods[index],
      selection,
      ...balances[index],
      transferClearingUnitBuckets: clearing[index],
      ...(selections.length === 1
        ? range
        : selectHistoryPeriodInputs(range, selection, holdingIds, cashIds)),
    },
  }));
}

async function loadSinglePeriodBalances(
  db: Prisma.TransactionClient,
  accountBookId: string,
  accountIds: string[],
  holdingIds: string[],
  selection: PeriodBaseData["selection"],
) {
  async function balances(ids: string[], before: Date) {
    if (!ids.length) return [];
    const rows = await db.booking.groupBy({
      by: ["accountId"],
      where: { accountBookId, accountId: { in: ids }, date: { lt: before } },
      _sum: { value: true },
    });
    return rows.map((row) => ({
      accountId: row.accountId,
      rawBalance: toMoney(row._sum.value ?? 0),
    }));
  }
  return {
    endOfPeriodRawBalances: await balances(
      accountIds,
      selection.queryEndExclusive,
    ),
    initialHoldingBalances: selection.isBeforeAccountBookStart
      ? []
      : await balances(holdingIds, selection.from),
  };
}
