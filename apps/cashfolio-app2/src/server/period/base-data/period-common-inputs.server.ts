import {
  AccountType,
  EquityAccountSubtype,
} from "../../../.prisma-client/enums";
import { ASSET_CLASS_SCHEME_ID } from "../../../shared/classification/asset-class";
import { startOfUtcDay } from "../../../shared/date";
import {
  assetClassSelection,
  withAssetClassId,
} from "../../classification-data.server";
import { filterConvertibleHoldingAccounts } from "../../holdings/events";
import type { PeriodReadClient } from "./period-read-client";
import type {
  PeriodBaseData,
  PeriodBaseAssetLiabilityAccount,
} from "./period-base-data-types";

export class PeriodRevisionChanged extends Error {}

export async function verifyPeriodRevision(
  db: PeriodReadClient,
  accountBookId: string,
  expected: string,
) {
  const book = await db.accountBook.findUniqueOrThrow({
    where: { id: accountBookId },
    select: { periodCacheRevision: true },
  });
  if (book.periodCacheRevision !== expected) throw new PeriodRevisionChanged();
}

export async function readPeriodBook(
  db: PeriodReadClient,
  accountBookId: string,
) {
  const accountBook = await db.accountBook.findUniqueOrThrow({
    where: { id: accountBookId },
    select: {
      referenceCurrency: true,
      startDate: true,
      periodCacheRevision: true,
      classificationSchemes: {
        where: { id: ASSET_CLASS_SCHEME_ID },
        select: {
          nodes: {
            select: { id: true, name: true, parentId: true, sortOrder: true },
          },
        },
      },
    },
  });

  const referenceCurrency = accountBook.referenceCurrency.toUpperCase();

  return {
    accountBookId,
    revision: accountBook.periodCacheRevision,
    referenceCurrency,
    accountBookStartDate: startOfUtcDay(accountBook.startDate),
    assetClasses: accountBook.classificationSchemes.flatMap(
      (scheme) => scheme.nodes,
    ),
  };
}

export const balanceAccountSelect = {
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
  trackingMethod: true,
} as const;

export function readEquityAccounts(
  db: PeriodReadClient,
  accountBookId: string,
) {
  return db.account.findMany({
    where: {
      accountBookId,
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
  });
}

export type PeriodMetadata = Awaited<ReturnType<typeof readPeriodBook>> & {
  allAccountGroups: PeriodBaseData["allAccountGroups"];
  balanceAccounts: Omit<PeriodBaseAssetLiabilityAccount, "assetClassId">[];
};

export function preparePeriodCommonInputs(
  metadata: Omit<PeriodMetadata, "balanceAccounts">,
  balanceAccounts: Array<
    PeriodMetadata["balanceAccounts"][number] & {
      classifications: { nodeId: string }[];
    }
  >,
  allEquityAccounts: Awaited<ReturnType<typeof readEquityAccounts>>,
) {
  const {
    accountBookId,
    revision,
    referenceCurrency,
    accountBookStartDate,
    assetClasses,
    allAccountGroups,
  } = metadata;
  const holdingAccountsResolved = filterConvertibleHoldingAccounts(
    balanceAccounts,
    referenceCurrency,
  );
  const baseAssetLiabilityAccounts = balanceAccounts.map(withAssetClassId);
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
  const equityAccountById: ReadonlyMap<
    string,
    (typeof equityAccounts)[number]
  > = new Map(equityAccounts.map((account) => [account.id, account]));

  return {
    accountBookId,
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
  };
}

export type PeriodCommonInputs = Readonly<
  ReturnType<typeof preparePeriodCommonInputs>
>;

// Standalone reports read every input through the period's own transaction.
export async function readPeriodCommonInputs(
  db: PeriodReadClient,
  accountBookId: string,
): Promise<PeriodCommonInputs> {
  const book = await readPeriodBook(db, accountBookId);
  const [allAccountGroups, balanceAccounts, allEquityAccounts] =
    await Promise.all([
      db.accountGroup.findMany({
        where: { accountBookId },
        select: { id: true, name: true, parentGroupId: true },
      }),
      db.account.findMany({
        where: { accountBookId, type: { in: [AccountType.BALANCE] } },
        select: {
          ...balanceAccountSelect,
          classifications: assetClassSelection,
        },
      }),
      readEquityAccounts(db, accountBookId),
    ]);
  return preparePeriodCommonInputs(
    { ...book, allAccountGroups },
    balanceAccounts,
    allEquityAccounts,
  );
}
