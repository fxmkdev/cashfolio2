import type { Prisma } from "../../.prisma-client/client";
import { toMoney } from "../../shared/money";
import type { resolveBookingPeriodRange } from "../../shared/transactions/transaction-period";
import type { readLedgerPageInput } from "../ledger-input-validation";

type BookingClient = Pick<Prisma.TransactionClient, "booking">;
type LedgerInput = ReturnType<typeof readLedgerPageInput>;

export async function readLedgerCarry(
  db: BookingClient,
  { accountBookId, accountId }: LedgerInput,
  range: ReturnType<typeof resolveBookingPeriodRange> | null,
) {
  if (!range || range.from >= range.toExclusive)
    return { balanceBeforePeriod: toMoney(0), hasBookingsBeforePeriod: false };
  const result = await db.booking.aggregate({
    where: { accountBookId, accountId, date: { lt: range.from } },
    _sum: { value: true },
    _count: { _all: true },
  });
  return {
    balanceBeforePeriod: toMoney(result._sum.value ?? toMoney(0)),
    hasBookingsBeforePeriod: result._count._all > 0,
  };
}

export function readPeriodBookings(
  db: BookingClient,
  data: LedgerInput,
  periodRange: ReturnType<typeof resolveBookingPeriodRange> | null,
) {
  return db.booking.findMany({
    where: {
      accountId: data.accountId,
      accountBookId: data.accountBookId,
      ...(periodRange
        ? {
            date: {
              gte: periodRange.from,
              lt: periodRange.toExclusive,
            },
          }
        : {}),
    },
    orderBy: [
      { date: "asc" },
      { transaction: { createdAt: "asc" } },
      { id: "asc" },
    ],
    select: {
      id: true,
      date: true,
      description: true,
      value: true,
      unit: true,
      currency: true,
      cryptocurrency: true,
      symbol: true,
      tradeCurrency: true,
      transactionId: true,
      transaction: {
        select: {
          description: true,
          bookings: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: {
              account: {
                select: {
                  id: true,
                  name: true,
                  type: true,
                  equityAccountSubtype: true,
                },
              },
            },
          },
        },
      },
    },
  });
}
