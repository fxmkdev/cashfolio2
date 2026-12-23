import {
  AccountType,
  EquityAccountSubtype,
} from "../../../.prisma-client/enums";
import {
  assetClassSelection,
  withAssetClassId,
} from "../../classification-data.server";
import { filterConvertibleHoldingAccounts } from "../../holdings/events";
import type { PeriodReadClient } from "./period-read-client";

function readBalanceAccounts(db: PeriodReadClient, accountBookId: string) {
  return db.account.findMany({
    where: {
      accountBookId,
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
  });
}

function readEquityAccounts(db: PeriodReadClient, accountBookId: string) {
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

function equityFilters(
  allEquityAccounts: Awaited<ReturnType<typeof readEquityAccounts>>,
) {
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

  return {
    equityAccountById,
    equityAccountIds,
    openingBalanceAccountIds,
    incomeExpenseAccountIds,
    excludedExecutionAccountIds,
  };
}

export async function loadPeriodAccounts(
  db: PeriodReadClient,
  accountBookId: string,
  referenceCurrency: string,
) {
  const [allAccountGroups, baseAssetLiabilityAccounts, allEquityAccounts] =
    await Promise.all([
      db.accountGroup.findMany({
        where: { accountBookId },
        select: { id: true, name: true, parentGroupId: true },
      }),
      readBalanceAccounts(db, accountBookId),
      readEquityAccounts(db, accountBookId),
    ]);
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

  return {
    metadata: {
      allAccountGroups,
      baseAssetLiabilityAccounts:
        baseAssetLiabilityAccounts.map(withAssetClassId),
      holdingAccountsResolved,
      hasCashAccounts: cashAccountIds.length > 0,
    },
    assetLiabilityAccountIds,
    holdingAccountIds,
    cashAccountIds,
    ...equityFilters(allEquityAccounts),
  };
}

export type PeriodAccounts = Awaited<ReturnType<typeof loadPeriodAccounts>>;
