import { assetClassNodeSelection } from "../../classification-data.server";
import type { Prisma } from "../../../.prisma-client/client";
import { prisma } from "../../../prisma.server";
import { addUtcDays, startOfUtcDay } from "../../../shared/date";
import { toMoney } from "../../../shared/money";
import { normalizePeriodValue } from "../../../shared/reporting/period";
import { checkResourceBudget } from "../../resource-context.server";
import { historyRevisionChanged } from "../history/history-revision.server";
import {
  getPeriodEndExclusive,
  getEffectivePeriodStart,
  resolvePeriodSelection,
} from "../period-selection";
import {
  loadHistoryClearingBuckets,
  loadTransferClearingUnitBuckets,
} from "../transfer-clearing/period-transfer-clearing.server";
import { loadHistoryBalances } from "./history-balances.server";
import { selectHistoryPeriodInputs } from "./history-period-inputs";
import {
  loadPeriodAccounts,
  type PeriodAccounts,
} from "./period-base-data-accounts.server";
import { loadPeriodCashFlowTransactionsRaw } from "./period-base-data-cash-flow-transactions.server";
import { loadPeriodRangeInputs } from "./period-base-data-queries.server";
import type { PeriodBaseData } from "./period-base-data-types";
import type { BookReadClient } from "../../book-read-client";

type SnapshotClient = BookReadClient &
  Pick<Prisma.TransactionClient, "$queryRaw">;

type PeriodBaseDataInput = {
  accountBookId: string;
  period?: unknown;
  includeFlow?: boolean;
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
    includeFlow: args.includeFlow,
  });
  return snapshot;
}

export const HISTORY_SNAPSHOT_LIMIT = 4;

type PeriodRange = {
  comparisonEnd?: Date;
  accountBookId: string;
  periods: string[];
  expectedRevision?: string;
  includeFlow?: boolean;
};

export async function loadPeriodBaseDataSnapshots(
  args: PeriodRange,
): Promise<PeriodBaseDataSnapshot[]> {
  if (
    !args.periods.length ||
    args.periods.length > HISTORY_SNAPSHOT_LIMIT ||
    (args.includeFlow && args.periods.length !== 1)
  )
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

async function loadBook(db: BookReadClient, args: PeriodRange) {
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
            orderBy: [
              { parentId: { sort: "asc", nulls: "first" } },
              { sortOrder: "asc" },
              { id: "asc" },
            ],
            select: assetClassNodeSelection,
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

  return accountBook;
}

function resolveSelections(
  periods: string[],
  accountBookStartDate: Date,
  comparisonEnd?: Date,
) {
  const now = new Date();
  const selections = periods.map((periodValue) => {
    const selection = resolvePeriodSelection({
      periodValue,
      now,
      firstBookingDate: accountBookStartDate,
    });
    if (comparisonEnd) {
      if (
        periods.length !== 1 ||
        comparisonEnd < selection.from ||
        comparisonEnd > selection.to
      )
        throw new Error("Invalid comparison cutoff.");
      selection.to = comparisonEnd;
    }
    const bounds = { ...selection, minPeriodDate: accountBookStartDate };
    return {
      ...bounds,
      queryEndExclusive: getPeriodEndExclusive(selection.to),
      initialHoldingDate: addUtcDays(getEffectivePeriodStart(bounds), -1),
      isBeforeAccountBookStart: selection.to < accountBookStartDate,
    };
  });
  for (let i = 1; i < selections.length; i++) {
    if (
      selections[i].from.getTime() !==
      selections[i - 1].queryEndExclusive.getTime()
    )
      throw new Error("Expected adjacent reporting periods.");
  }

  return selections;
}

async function loadEndpoints(
  db: SnapshotClient,
  accountBookId: string,
  referenceCurrency: string,
  accounts: PeriodAccounts,
  selections: PeriodBaseData["selection"][],
  holdingIds: Set<string>,
) {
  const { assetLiabilityAccountIds, holdingAccountIds } = accounts;
  if (selections.length === 1) {
    const [balances, clearing] = await Promise.all([
      loadSinglePeriodBalances(
        db,
        accountBookId,
        assetLiabilityAccountIds,
        holdingAccountIds,
        selections[0],
      ),
      loadTransferClearingUnitBuckets(
        {
          accountBookId,
          periodEndExclusive: selections[0].queryEndExclusive,
          referenceCurrency,
        },
        db,
      ),
    ]);
    return [{ ...balances, transferClearingUnitBuckets: clearing }];
  }
  const balances = await loadHistoryBalances(
    db,
    accountBookId,
    assetLiabilityAccountIds,
    holdingIds,
    selections,
  );
  checkResourceBudget();
  const clearing = await loadHistoryClearingBuckets(
    db,
    accountBookId,
    referenceCurrency,
    selections.map((selection) => selection.queryEndExclusive),
  );
  return balances.map((row, index) => ({
    ...row,
    transferClearingUnitBuckets: clearing[index],
  }));
}

async function loadPeriodBaseDataFromClient(
  args: PeriodRange,
  db: SnapshotClient,
): Promise<PeriodBaseDataSnapshot[]> {
  const { accountBookId, periods } = args;
  const accountBook = await loadBook(db, args);
  const referenceCurrency = accountBook.referenceCurrency.toUpperCase();
  const accounts = await loadPeriodAccounts(
    db,
    accountBookId,
    referenceCurrency,
  );
  const selections = resolveSelections(
    periods,
    startOfUtcDay(accountBook.startDate),
    args.comparisonEnd,
  );
  const holdingIds = new Set(accounts.holdingAccountIds);
  const cashIds = new Set(accounts.cashAccountIds);
  const endpoints = await loadEndpoints(
    db,
    accountBookId,
    referenceCurrency,
    accounts,
    selections,
    holdingIds,
  );
  checkResourceBudget();
  const range = await loadPeriodRangeInputs(
    db,
    accountBookId,
    accounts,
    selections,
  );
  const flow = args.includeFlow
    ? await loadFlowInputs(db, {
        accountBookId,
        referenceCurrency,
        revision: accountBook.periodCacheRevision,
        accounts,
        selection: selections[0],
        closingClearing: endpoints[0].transferClearingUnitBuckets,
        cashFlowTransactions: range.cashFlowTransactions,
      })
    : undefined;
  const assetClasses = accountBook.classificationSchemes.flatMap(
    (scheme) => scheme.nodes,
  );
  return selections.map((selection, index) => ({
    revision: accountBook.periodCacheRevision,
    data: {
      ...accounts.metadata,
      accountBookId,
      referenceCurrency,
      assetClasses,
      periodValue: periods[index],
      selection,
      ...endpoints[index],
      ...(selections.length === 1
        ? range
        : selectHistoryPeriodInputs(range, selection, holdingIds, cashIds)),
      ...flow,
    },
  }));
}

async function loadSinglePeriodBalances(
  db: BookReadClient,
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
      : await balances(holdingIds, getEffectivePeriodStart(selection)),
  };
}

// Add both cutoffs to the Report snapshot without extending the scalar
// History path or mutating the cash transactions shared by its periods.
async function loadFlowInputs(
  db: BookReadClient,
  args: Pick<
    PeriodBaseData,
    "accountBookId" | "referenceCurrency" | "selection" | "cashFlowTransactions"
  > & {
    accounts: PeriodAccounts;
    revision: string;
    closingClearing: PeriodBaseData["transferClearingUnitBuckets"];
  },
) {
  checkResourceBudget();
  const {
    accountBookId,
    referenceCurrency,
    revision,
    selection,
    accounts,
    closingClearing,
    cashFlowTransactions,
  } = args;
  const { assetLiabilityAccountIds, cashAccountIds, openingBalanceAccountIds } =
    accounts;
  const {
    isBeforeAccountBookStart,
    from: queryStart,
    queryEndExclusive,
  } = selection;
  const start = getEffectivePeriodStart(selection);
  const flowOpening = await loadFlowOpening(db, {
    accountBookId,
    assetLiabilityAccountIds,
    referenceCurrency,
    start,
    revision,
  });
  if (
    isBeforeAccountBookStart ||
    !flowOpening.clearing.length ||
    !closingClearing.length
  )
    return { flowOpening };
  const spanning = await loadPeriodCashFlowTransactionsRaw(
    {
      accountBookId,
      cashAccountIds,
      openingBalanceAccountIds,
      queryStart,
      queryEndExclusive,
      spanning: true,
    },
    db,
  );
  return {
    flowOpening,
    cashFlowTransactions: cashFlowTransactions.concat(spanning),
  };
}

async function loadFlowOpening(
  db: BookReadClient,
  {
    accountBookId,
    assetLiabilityAccountIds,
    referenceCurrency,
    start,
    revision,
  }: {
    accountBookId: string;
    assetLiabilityAccountIds: string[];
    referenceCurrency: string;
    start: Date;
    revision: string;
  },
): Promise<NonNullable<PeriodBaseData["flowOpening"]>> {
  const balances = assetLiabilityAccountIds.length
    ? await db.booking.groupBy({
        by: ["accountId"],
        where: {
          accountBookId,
          accountId: { in: assetLiabilityAccountIds },
          date: { lt: start },
        },
        _sum: { value: true },
      })
    : [];
  const clearing = await loadTransferClearingUnitBuckets(
    {
      accountBookId,
      periodEndExclusive: start,
      referenceCurrency,
    },
    db,
  );
  return {
    revision,
    balances: balances.map((row) => ({
      accountId: row.accountId,
      rawBalance: toMoney(row._sum.value ?? 0),
    })),
    clearing,
  };
}
