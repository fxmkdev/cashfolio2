import { expect, vi } from "vitest";
import { toMoney, type Money } from "../../../shared/money";
import {
  convertBookingValueToReference,
  getPeriodOverview,
  getUnitToReferenceExchangeRate,
  isEquityBookingQuery,
  isTransferClearingBookingQuery,
  prisma,
  resetOverview,
} from "./period-overview.test-support";

const cutoff = new Date("2027-01-01");
const start = new Date("2022-01-01");
export const posted = new Date("2026-02-12");
export const before = new Date("2021-12-30");
export const closing = new Date("2026-12-31");
export const clearing = "virtual:transfer-clearing:account:currency:USD";

export function leg(
  id: string,
  accountId: string,
  value: number,
  date = posted,
) {
  return {
    id,
    accountId,
    date,
    value: toMoney(value),
    unit: "CURRENCY",
    currency: accountId === "CHF" ? "CHF" : "USD",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    account: { type: "BALANCE", equityAccountSubtype: null },
  };
}
type Leg = ReturnType<typeof leg>;

export function trade(
  id: string,
  account: string,
  quantity: number,
  cost: number,
  day: string,
) {
  const date = new Date(day);
  return [
    leg(id, account, quantity, date),
    leg(id + "-counterpart", "CHF", -cost, date),
  ];
}

export function move(from: string, to: string, quantity: number, day: string) {
  const date = new Date(day);
  return [
    leg(from + "-out", from, -quantity, date),
    leg(to + "-in", to, quantity, date),
  ];
}

export async function snapshot(
  pending: Leg[],
  missing?: Date,
  opening: Record<string, number> = { A: 100 },
  settled: Leg[][] = [],
) {
  const rate = (day: Date) => {
    expect(day < cutoff).toBe(true);
    if (day.getTime() === missing?.getTime()) return null;
    return toMoney(day < start ? "0.8" : "0.9");
  };
  convertBookingValueToReference.mockImplementation(
    async ({
      value,
      date,
      currency,
    }: {
      value: Money;
      date: Date;
      currency: string;
    }) => (currency === "CHF" ? value : (rate(date)?.times(value) ?? null)),
  );
  getUnitToReferenceExchangeRate.mockImplementation(async ({ date }) =>
    rate(date),
  );
  const all = [...pending, ...settled.flat()];
  const accounts = [
    ...new Set([
      "A",
      "B",
      ...all
        .filter((b) => b.account.type === "BALANCE")
        .map((b) => b.accountId),
    ]),
  ];
  prisma.account.findMany.mockImplementation(async ({ where }) =>
    where.type === "EQUITY"
      ? [
          {
            id: "expense",
            name: "Expense",
            groupId: null,
            equityAccountSubtype: "EXPENSE",
          },
        ]
      : accounts.map((id) => ({
          ...leg(id, id, 0),
          name: id,
          type: "BALANCE",
          isCashAccount: false,
          groupId: "group",
          classifications: [],
        })),
  );
  prisma.booking.groupBy.mockImplementation(async ({ where }) =>
    accounts
      .filter((id) => where.accountId.in.includes(id))
      .flatMap((accountId) => {
        const bookings = all.filter(
          (b) =>
            b.accountId === accountId &&
            b.date >= start &&
            b.date < where.date.lt,
        );
        if (!bookings.length && !opening[accountId]) return [];
        return {
          accountId,
          _count: { _all: Number(!!opening[accountId]) + bookings.length },
          _sum: {
            value: bookings.reduce(
              (v, b) => v.plus(b.value),
              toMoney(opening[accountId] ?? 0),
            ),
          },
        };
      }),
  );
  // The only data for a pending transaction is its already posted leg.
  prisma.booking.findMany.mockImplementation(async (args) => {
    if (isEquityBookingQuery(args))
      return pending
        .filter((b) => b.account.type === "EQUITY")
        .map((b) => ({ ...b, transactionId: "tx-" + b.id }));
    if (!isTransferClearingBookingQuery(args)) return [];
    const boundary = args.where.date.lt;
    expect(args.where.transaction.bookings.some.date.gte).toEqual(boundary);
    const crossing = [
      ...pending,
      ...settled.filter((t) => t.some((b) => b.date >= boundary)).flat(),
    ];
    return crossing
      .filter((b) => b.date < boundary)
      .map((b) => ({ ...b, transactionId: "tx-" + b.id }));
  });
  prisma.transaction.findMany.mockImplementation(async ({ where, select }) => {
    if (!select.bookings.select.account.select.equityAccountSubtype) return [];
    expect(where.AND).toContainEqual({
      bookings: { none: { date: { gte: cutoff } } },
    });
    return settled.map((bookings, i) => ({ id: "completed-" + i, bookings }));
  });
  return getPeriodOverview({
    data: { accountBookId: "book", period: "5y-2026" },
  });
}

export function prepareClearingSnapshot() {
  resetOverview();
  vi.setSystemTime(new Date("2027-03-01"));
  prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
    classificationSchemes: [],
    referenceCurrency: "CHF",
    startDate: start,
    periodCacheRevision: "1",
  });
  prisma.accountGroup.findMany.mockResolvedValue([
    { id: "group", name: "USD", parentGroupId: null },
  ]);
}
