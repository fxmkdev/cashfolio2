import type { Prisma } from "../../../.prisma-client/client";
import { prisma } from "../../../prisma.server";
import {
  assetClassSelection,
  withAssetClassId,
} from "../../classification-data.server";
import { toNumericMoney } from "../../money-boundary";
import { toMoney, moneyIsZero } from "../../../shared/money";
import { isBalanceAccount } from "../../../shared/accounts/account-presentation";
import type { AccountTreeRow } from "../../../shared/accounts/account-tree";
import type { StatementImportCsvFormat } from "../../../shared/statement-import-csv-format";
import {
  getGroupHierarchy,
  hasInactiveAncestorGroup,
} from "../hierarchy/groups.server";
import {
  addUtcDays,
  getOpeningBalancesBookingDate,
  getUtcDayRange,
  startOfUtcDay,
} from "../../../shared/date";
import {
  accountTypeRequiresZeroBalanceForArchive,
  getAccountArchiveAvailability,
  getAccountDeleteAvailability,
  getAccountUnarchiveAvailability,
} from "../../../shared/accounts/account-tree-rules";
import type { LedgerAccountActionDataInput } from "./types";

export function fetchLedgerAccount(
  data: LedgerAccountActionDataInput,
  db: Pick<Prisma.TransactionClient, "account">,
) {
  return db.account
    .findUnique({
      where: {
        id_accountBookId: {
          id: data.accountId,
          accountBookId: data.accountBookId,
        },
      },
      select: {
        id: true,
        name: true,
        type: true,
        equityAccountSubtype: true,
        unit: true,
        currency: true,
        cryptocurrency: true,
        symbol: true,
        tradeCurrency: true,
        statementImportCsvFormat: true,
        classifications: assetClassSelection,
        trackingMethod: true,
        isCashAccount: true,
        groupId: true,
        isActive: true,
        sortOrder: true,
      },
    })
    .then((account) =>
      account
        ? {
            ...withAssetClassId(account),
            statementImportCsvFormat:
              account.statementImportCsvFormat as StatementImportCsvFormat | null,
          }
        : null,
    );
}

export async function queryLedgerAccountActionData(
  data: LedgerAccountActionDataInput,
) {
  const [account, book, groupById] = await Promise.all([
    fetchLedgerAccount(data, prisma),
    prisma.accountBook.findUniqueOrThrow({
      where: { id: data.accountBookId },
      select: { startDate: true },
    }),
    getGroupHierarchy(data.accountBookId),
  ]);
  if (!account) {
    throw new Error(
      `Ledger account action data not found for accountId=${data.accountId}, accountBookId=${data.accountBookId}.`,
    );
  }

  return readLedgerActions(data, prisma, {
    account,
    startDate: book.startDate,
    groupById,
    today: startOfUtcDay(new Date()),
  });
}

type LedgerActionContext = {
  account: NonNullable<Awaited<ReturnType<typeof fetchLedgerAccount>>>;
  groupById: Awaited<ReturnType<typeof getGroupHierarchy>>;
  startDate: Date;
  today: Date;
};

async function readActionBalances(
  data: LedgerAccountActionDataInput,
  db: Pick<Prisma.TransactionClient, "booking">,
  { account, startDate, today }: LedgerActionContext,
) {
  const requiresZeroBalance = accountTypeRequiresZeroBalanceForArchive(
    account.type,
  );
  const openingBalanceRange = getUtcDayRange(
    getOpeningBalancesBookingDate(startDate),
  );
  const where = {
    accountBookId: data.accountBookId,
    accountId: data.accountId,
  };
  const [current, scheduled, opening] = await Promise.all([
    db.booking.aggregate({
      where: { ...where, date: { lt: addUtcDays(today, 1) } },
      _sum: { value: true },
    }),
    db.booking.aggregate({
      where,
      _sum: { value: true },
      _count: { _all: true },
    }),
    requiresZeroBalance
      ? db.booking.aggregate({
          where: {
            ...where,
            date: {
              gte: openingBalanceRange.start,
              lt: openingBalanceRange.endExclusive,
            },
          },
          _sum: { value: true },
        })
      : null,
  ]);

  return {
    balance: toMoney(current._sum.value ?? toMoney(0)),
    openingBalance:
      opening?._sum.value == null ? null : toMoney(opening._sum.value),
    hasZeroBalance:
      !requiresZeroBalance || moneyIsZero(scheduled._sum.value ?? toMoney(0)),
    hasBookings: scheduled._count._all > 0,
  };
}

export async function readLedgerActions(
  data: LedgerAccountActionDataInput,
  db: Pick<Prisma.TransactionClient, "booking">,
  context: LedgerActionContext,
): Promise<AccountTreeRow> {
  const { account, groupById } = context;
  const { balance, openingBalance, hasZeroBalance, hasBookings } =
    await readActionBalances(data, db, context);
  const deleteAvailability = getAccountDeleteAvailability(hasBookings);
  const archiveAvailability = getAccountArchiveAvailability({
    isActive: account.isActive,
    hasZeroBalance,
  });
  const unarchiveAvailability = getAccountUnarchiveAvailability({
    isActive: account.isActive,
    hasInactiveAncestor: hasInactiveAncestorGroup(account.groupId, groupById),
  });

  return toNumericMoney({
    ...account,
    nodeType: "account",
    balance: isBalanceAccount(account) ? balance : null,
    balanceInReferenceCurrency: null,
    openingBalance: isBalanceAccount(account) ? openingBalance : null,
    parentId: account.groupId ?? undefined,
    groupId: account.groupId ?? undefined,
    deletable: deleteAvailability.enabled,
    deleteDisabledReason: deleteAvailability.disabledReason,
    archivable: archiveAvailability.enabled,
    archiveDisabledReason: archiveAvailability.disabledReason,
    unarchivable: unarchiveAvailability.enabled,
    unarchiveDisabledReason: unarchiveAvailability.disabledReason,
  });
}
