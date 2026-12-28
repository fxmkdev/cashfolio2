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

export async function readLedgerActions(
  data: LedgerAccountActionDataInput,
  db: Pick<Prisma.TransactionClient, "booking">,
  {
    account,
    startDate,
    groupById,
    today,
  }: {
    account: NonNullable<Awaited<ReturnType<typeof fetchLedgerAccount>>>;
    startDate: Date;
    groupById: Awaited<ReturnType<typeof getGroupHierarchy>>;
    today: Date;
  },
): Promise<AccountTreeRow> {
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
  const rawBalance = toMoney(current._sum.value ?? toMoney(0));
  const hasZeroBalance =
    !requiresZeroBalance || moneyIsZero(scheduled._sum.value ?? toMoney(0));
  const deleteAvailability = getAccountDeleteAvailability(
    scheduled._count._all > 0,
  );
  const archiveAvailability = getAccountArchiveAvailability({
    isActive: account.isActive,
    hasZeroBalance,
  });
  const unarchiveAvailability = getAccountUnarchiveAvailability({
    isActive: account.isActive,
    hasInactiveAncestor: hasInactiveAncestorGroup(account.groupId, groupById),
  });

  const openingRawBalance =
    opening?._sum.value == null ? null : toMoney(opening._sum.value);

  return toNumericMoney({
    ...account,
    nodeType: "account",
    balance: isBalanceAccount(account) ? rawBalance : null,
    balanceInReferenceCurrency: null,
    openingBalance:
      openingRawBalance == null
        ? null
        : isBalanceAccount(account)
          ? openingRawBalance
          : null,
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
