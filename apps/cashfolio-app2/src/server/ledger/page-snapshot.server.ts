import { notFound, rootRouteId } from "@tanstack/react-router";
import type { Prisma } from "../../.prisma-client/client";
import { AccountType, Unit } from "../../.prisma-client/enums";
import { prisma } from "../../prisma.server";
import {
  addUtcDays,
  startOfUtcDay,
  getOpeningBalancesBookingDate,
} from "../../shared/date";
import { resolveBookingPeriodRange } from "../../shared/transactions/transaction-period";
import { isLedgerPeriodFilterAvailable } from "../../shared/accounts/ledger-period";
import { readRecordedGainLossEligibility } from "../accounts/gain-loss/queries.server";
import {
  fetchLedgerAccount,
  readLedgerActions,
} from "../accounts/queries/ledger-actions.server";
import { fetchAccountList } from "../accounts/queries/selectors.server";
import type { readLedgerPageInput } from "../ledger-input-validation";
import { readLedgerCarry, readPeriodBookings } from "./bookings.server";

type LedgerInput = ReturnType<typeof readLedgerPageInput>;
type BookingClient = Pick<Prisma.TransactionClient, "booking">;

export function withLedgerSnapshot<T>(
  read: (db: Prisma.TransactionClient, today: Date) => Promise<T>,
) {
  return prisma.$transaction(
    async (db) => {
      await db.$executeRaw`SET TRANSACTION READ ONLY`;
      return read(db, startOfUtcDay(new Date()));
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );
}

export async function requireLedgerAccount(
  data: Pick<LedgerInput, "accountBookId" | "accountId">,
  db: Pick<Prisma.TransactionClient, "account">,
) {
  const account = await fetchLedgerAccount(data, db);
  if (!account) throw notFound({ routeId: rootRouteId });
  return account;
}

export function readLedgerBook(
  accountBookId: string,
  db: Pick<Prisma.TransactionClient, "accountBook">,
) {
  return db.accountBook.findUniqueOrThrow({
    where: { id: accountBookId },
    select: { startDate: true, referenceCurrency: true },
  });
}

export async function readLedgerBookings(
  db: BookingClient,
  data: LedgerInput,
  book: { startDate: Date; referenceCurrency: string },
  today: Date,
  includeFirstBookingDate: boolean,
) {
  const periodRange = data.period
    ? resolveBookingPeriodRange(data.period, book.startDate, today)
    : null;
  const carryOverMetadata = await readLedgerCarry(db, data, periodRange);
  const bookings = await readPeriodBookings(db, data, periodRange);
  const firstBooking = includeFirstBookingDate
    ? await db.booking.findFirst({
        where: { accountId: data.accountId, accountBookId: data.accountBookId },
        orderBy: [{ date: "asc" }, { id: "asc" }],
        select: { date: true },
      })
    : null;
  return {
    bookings,
    carryOverMetadata,
    firstBooking,
    periodRange,
    referenceCurrency: book.referenceCurrency.toUpperCase(),
  };
}

export async function readLedgerBounds(
  db: BookingClient,
  data: { accountBookId: string; accountId?: string },
  startDate: Date,
  today: Date,
) {
  const latestBooking = await db.booking.findFirst({
    where: {
      accountBookId: data.accountBookId,
      ...(data.accountId ? { accountId: data.accountId } : undefined),
    },
    orderBy: [{ date: "desc" }, { id: "desc" }],
    select: { date: true },
  });

  const accountBookStartDate = startOfUtcDay(startDate);
  const openingBalancesBookingDate =
    getOpeningBalancesBookingDate(accountBookStartDate);
  const latestBookingDay = latestBooking
    ? startOfUtcDay(latestBooking.date)
    : null;
  const maxDate =
    latestBookingDay && latestBookingDay > today ? latestBookingDay : today;

  return {
    minBookingDate: accountBookStartDate.toISOString(),
    maxDate: maxDate.toISOString(),
    currentDate: today.toISOString(),
    openingBalancesBookingDate: openingBalancesBookingDate.toISOString(),
  };
}

export function loadLedgerPageSnapshot(data: LedgerInput) {
  return withLedgerSnapshot(async (db, today) => {
    const account = await requireLedgerAccount(data, db);
    const book = await readLedgerBook(data.accountBookId, db);
    const metadata = await fetchAccountList(data.accountBookId, db);
    const isBalance = account.type === AccountType.BALANCE;
    const filterable = isLedgerPeriodFilterAvailable(account);
    const ledger = await readLedgerBookings(
      db,
      { ...data, period: filterable ? data.period : undefined },
      book,
      today,
      isBalance,
    );
    const periodBounds = await readLedgerBounds(
      db,
      data,
      book.startDate,
      today,
    );
    const accountTreeRow = await readLedgerActions(data, db, {
      account,
      startDate: book.startDate,
      today,
      groupById: new Map(
        metadata.accountGroups.map((group) => [group.id, group]),
      ),
    });
    const isReferenceCurrency =
      account.unit === Unit.CURRENCY &&
      account.currency?.toUpperCase() === ledger.referenceCurrency;
    // Direct rolling links can be clamped to an earlier closed month.
    const tomorrow = addUtcDays(today, 1);
    const periodEnd = ledger.periodRange?.toExclusive;
    const showGainLoss =
      isBalance &&
      (!isReferenceCurrency ||
        (await readRecordedGainLossEligibility(
          data,
          db,
          book.startDate,
          periodEnd && periodEnd < tomorrow ? periodEnd : tomorrow,
        )));
    return {
      account,
      metadata,
      ledger,
      periodBounds,
      accountTreeRow,
      showGainLoss,
      includeReferenceValues: filterable && account.type === AccountType.EQUITY,
    };
  });
}
