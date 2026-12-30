import { toMoney, moneyAdd } from "../../../shared/money";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import { prisma } from "../../../prisma.server";
import { checkResourceBudget } from "../../resource-context.server";
import type { BookReadClient } from "../../book-read-client";

import {
  TRANSFER_CLEARING_BOOKINGS_PAGE_SIZE,
  type TransferClearingBooking,
  type TransferClearingUnitBucket,
} from "./period-transfer-clearing-types";

function toTransferClearingUnitDescriptor(args: {
  booking: TransferClearingBooking;
  referenceCurrency: string;
}): Omit<TransferClearingUnitBucket, "rawBalance" | "bookings"> | null {
  if (args.booking.unit === Unit.CURRENCY) {
    if (!args.booking.currency) {
      return null;
    }
    const normalizedCurrency = args.booking.currency.toUpperCase();
    return {
      unitKey: `currency:${normalizedCurrency}`,
      unitLabel: normalizedCurrency,
      unitType: "currency",
      unit: Unit.CURRENCY,
      currency: normalizedCurrency,
      cryptocurrency: null,
      symbol: null,
      tradeCurrency: null,
      isNonReferenceUnit: normalizedCurrency !== args.referenceCurrency,
    };
  }

  if (args.booking.unit === Unit.SECURITY) {
    if (!args.booking.symbol || !args.booking.tradeCurrency) {
      return null;
    }
    const normalizedSymbol = args.booking.symbol.toUpperCase();
    const normalizedTradeCurrency = args.booking.tradeCurrency.toUpperCase();
    return {
      unitKey: `security:${normalizedSymbol}:${normalizedTradeCurrency}`,
      unitLabel: `${normalizedSymbol}:${normalizedTradeCurrency}`,
      unitType: "security",
      unit: Unit.SECURITY,
      currency: null,
      cryptocurrency: null,
      symbol: normalizedSymbol,
      tradeCurrency: normalizedTradeCurrency,
      isNonReferenceUnit: true,
    };
  }

  if (!args.booking.cryptocurrency) {
    return null;
  }

  const normalizedCryptocurrency = args.booking.cryptocurrency.toUpperCase();
  return {
    unitKey: `crypto:${normalizedCryptocurrency}`,
    unitLabel: normalizedCryptocurrency,
    unitType: "cryptocurrency",
    unit: Unit.CRYPTOCURRENCY,
    currency: null,
    cryptocurrency: normalizedCryptocurrency,
    symbol: null,
    tradeCurrency: null,
    isNonReferenceUnit: true,
  };
}

async function loadTransferClearingBookings(
  args: {
    accountBookId: string;
    periodEndExclusive: Date;
    crossingTransactionIds: string[];
  },
  db: ClearingClient,
): Promise<TransferClearingBooking[]> {
  const results: TransferClearingBooking[] = [];
  let nextBookingIdCursor: string | undefined;

  while (true) {
    checkResourceBudget();
    const bookingsPage = await db.booking.findMany({
      where: {
        accountBookId: args.accountBookId,
        date: { lt: args.periodEndExclusive },
        account: {
          OR: [
            {
              type: {
                in: [AccountType.BALANCE],
              },
            },
            {
              type: AccountType.EQUITY,
              equityAccountSubtype: {
                in: [EquityAccountSubtype.INCOME, EquityAccountSubtype.EXPENSE],
              },
            },
          ],
        },
        transactionId: { in: args.crossingTransactionIds },
      },
      orderBy: { id: "asc" },
      take: TRANSFER_CLEARING_BOOKINGS_PAGE_SIZE,
      ...(nextBookingIdCursor
        ? {
            cursor: {
              id_accountBookId: {
                id: nextBookingIdCursor,
                accountBookId: args.accountBookId,
              },
            },
            skip: 1,
          }
        : {}),
      select: {
        id: true,
        description: true,
        transactionId: true,
        accountId: true,
        account: { select: { type: true } },
        transaction: {
          select: {
            description: true,
            bookings: {
              where: {
                account: {
                  type: AccountType.BALANCE,
                },
              },
              select: { accountId: true },
            },
          },
        },
        date: true,
        value: true,
        unit: true,
        currency: true,
        cryptocurrency: true,
        symbol: true,
        tradeCurrency: true,
      },
    });

    if (bookingsPage.length === 0) {
      break;
    }

    for (const booking of bookingsPage) {
      results.push({
        id: booking.id,
        ...(booking.account?.type === AccountType.BALANCE && {
          postedAccountId: booking.accountId,
        }),
        originatingAccountIds:
          booking.account?.type === AccountType.BALANCE
            ? [booking.accountId]
            : [
                ...new Set(
                  (booking.transaction?.bookings ?? []).map(
                    (leg) => leg.accountId,
                  ),
                ),
              ],
        description: booking.description,
        transactionDescription: booking.transaction?.description ?? null,
        transactionId: booking.transactionId,
        date: booking.date,
        value: toMoney(booking.value),
        unit: booking.unit,
        currency: booking.currency,
        cryptocurrency: booking.cryptocurrency,
        symbol: booking.symbol,
        tradeCurrency: booking.tradeCurrency,
      });
    }

    nextBookingIdCursor = bookingsPage[bookingsPage.length - 1].id;
    if (bookingsPage.length < TRANSFER_CLEARING_BOOKINGS_PAGE_SIZE) {
      break;
    }
  }

  return results;
}

function aggregateTransferClearingUnitBuckets(args: {
  bookings: TransferClearingBooking[];
  referenceCurrency: string;
}): TransferClearingUnitBucket[] {
  const unitBucketByKey = new Map<string, TransferClearingUnitBucket>();

  for (const booking of args.bookings) {
    const descriptor = toTransferClearingUnitDescriptor({
      booking,
      referenceCurrency: args.referenceCurrency,
    });
    if (!descriptor) {
      continue;
    }

    const existing = unitBucketByKey.get(descriptor.unitKey);
    if (existing) {
      existing.rawBalance = moneyAdd(existing.rawBalance, booking.value);
      existing.bookings.push(booking);
      continue;
    }

    unitBucketByKey.set(descriptor.unitKey, {
      ...descriptor,
      rawBalance: booking.value,
      bookings: [booking],
    });
  }

  return Array.from(unitBucketByKey.values()).sort(
    (left, right) =>
      left.unitLabel.localeCompare(right.unitLabel, "en") ||
      left.unitKey.localeCompare(right.unitKey, "en"),
  );
}

type ClearingClient = Pick<BookReadClient, "booking">;

export async function loadTransferClearingUnitBuckets(
  args: {
    accountBookId: string;
    periodEndExclusive: Date;
    referenceCurrency: string;
  },
  db?: ClearingClient,
) {
  const load = async (client: ClearingClient) => {
    const [buckets] = await loadHistoryClearingBuckets(
      client,
      args.accountBookId,
      args.referenceCurrency,
      [args.periodEndExclusive],
    );
    return buckets;
  };
  if (db) return load(db);
  // Standalone opening balances also need the same snapshot across both reads.
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      return load(tx);
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );
}

/** Group every leg before applying account filters. A transaction can span
 * the entire report without having a single booking inside it. */
async function readSpans(
  db: ClearingClient,
  accountBookId: string,
  cutoffs: Date[],
  after?: string,
) {
  checkResourceBudget();
  return db.booking.groupBy({
    by: ["transactionId"],
    where: {
      accountBookId,
      ...(after !== undefined && { transactionId: { gt: after } }),
    },
    _min: { date: true },
    _max: { date: true },
    having: {
      OR: cutoffs.map((cutoff) => ({
        date: { _min: { lt: cutoff }, _max: { gte: cutoff } },
      })),
    },
    orderBy: { transactionId: "asc" },
    take: TRANSFER_CLEARING_BOOKINGS_PAGE_SIZE,
  });
}

export async function loadHistoryClearingBuckets(
  db: ClearingClient,
  accountBookId: string,
  referenceCurrency: string,
  cutoffs: Date[],
) {
  const bookings = cutoffs.map((): TransferClearingBooking[] => []);
  let after: string | undefined;
  while (cutoffs.length) {
    const spans = await readSpans(db, accountBookId, cutoffs, after);
    for (const [i, periodEndExclusive] of cutoffs.entries()) {
      const crossingTransactionIds = spans
        .filter(
          (row) =>
            row._min.date! < periodEndExclusive &&
            row._max.date! >= periodEndExclusive,
        )
        .map((row) => row.transactionId);
      if (!crossingTransactionIds.length) continue;
      const legs = await loadTransferClearingBookings(
        { accountBookId, periodEndExclusive, crossingTransactionIds },
        db,
      );
      for (const leg of legs) bookings[i].push(leg);
    }
    if (spans.length < TRANSFER_CLEARING_BOOKINGS_PAGE_SIZE) break;
    after = spans.at(-1)!.transactionId;
  }
  return bookings.map((rows) => {
    // Transaction pages may interleave in the previous booking-ID order.
    if (after !== undefined)
      rows.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return aggregateTransferClearingUnitBuckets({
      bookings: rows,
      referenceCurrency,
    });
  });
}
