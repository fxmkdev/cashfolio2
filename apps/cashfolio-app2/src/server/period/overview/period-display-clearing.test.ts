import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toMoney, type Money } from "../../../shared/money";
import type { FundNode } from "../../../shared/reporting/flow-of-funds";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import {
  cleanupOverview,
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
const posted = new Date("2026-02-12");
const before = new Date("2021-12-30");
const closing = new Date("2026-12-31");
const clearing = "virtual:transfer-clearing:account:currency:USD";

function leg(id: string, accountId: string, value: number, date = posted) {
  return {
    id,
    accountId,
    date,
    value: toMoney(value),
    unit: "CURRENCY",
    currency: "USD",
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    account: { type: "BALANCE", equityAccountSubtype: null },
  };
}
type Leg = ReturnType<typeof leg>;

async function snapshot(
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
    async ({ value, date }: { value: Money; date: Date }) =>
      rate(date)?.times(value) ?? null,
  );
  getUnitToReferenceExchangeRate.mockImplementation(async ({ date }) =>
    rate(date),
  );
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
      : ["A", "B"].map((id) => ({
          ...leg(id, id, 0),
          name: id,
          type: "BALANCE",
          isCashAccount: false,
          groupId: "group",
          classifications: [],
        })),
  );
  const all = [...pending, ...settled.flat()];
  prisma.booking.groupBy.mockImplementation(async ({ where }) =>
    ["A", "B"].map((accountId) => {
      const bookings = all.filter(
        (b) =>
          b.accountId === accountId &&
          b.date >= start &&
          b.date < where.date.lt,
      );
      return {
        accountId,
        _count: { _all: 1 + bookings.length },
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

type Report = Awaited<ReturnType<typeof snapshot>>;
type Figure = [number | null, ("partial" | "unavailable")?];
function checkAllocation(
  report: Report,
  amounts: Record<string, Figure>,
  parent: Figure,
  accountGroup = parent,
) {
  const display = buildPeriodDisplay(report);
  for (const roots of Object.values(report.flowOfFunds.all.allocation)) {
    const seen = new Set<string>();
    function check(node: FundNode): string[] {
      const ids = node.target
        ? [node.target.accountId]
        : node.children.flatMap(check);
      ids.forEach((id) => seen.add(id));
      const [value, issue] =
        ids.length === 1
          ? amounts[ids[0]!]!
          : ids.includes(clearing)
            ? parent
            : accountGroup;
      expect(
        display.fundMovements("all", node).movement,
        node.id,
      ).toMatchObject({ value, issue });
      return ids;
    }
    roots.forEach(check);
    expect(seen).toEqual(new Set(Object.keys(amounts)));
  }
}

describe("multi-year clearing at the report snapshot boundary", () => {
  beforeEach(() => {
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
  });
  afterEach(cleanupOverview);

  it("retains sender basis and the priced clearing posting without a closing quote", async () => {
    const report = await snapshot([leg("send", "A", -50)], closing);
    expect(report.flowOfFunds.all).toMatchObject({
      opening: 80,
      closing: 0,
      movement: 0,
      valuation: 0,
      difference: -80,
    });
    checkAllocation(
      report,
      { A: [-8, "partial"], [clearing]: [9, "partial"] },
      [1, "partial"],
    );
  });
  it("marks the sender and clearing unavailable when only the posting quote is missing", async () => {
    const report = await snapshot([leg("send", "A", -50)], posted);
    expect(report.flowOfFunds.all).toMatchObject({
      opening: 80,
      closing: 90,
      movement: 0,
      valuation: 10,
      difference: 0,
    });
    expect(report.skippedBookingsCount).toBe(1);
    checkAllocation(
      report,
      { A: [null, "unavailable"], [clearing]: [null, "unavailable"] },
      [null, "unavailable"],
    );
  });
  it("keeps the fully valued balance residuals and zero net complete", async () => {
    const report = await snapshot([leg("send", "A", -50)]);
    checkAllocation(report, { A: [-9], [clearing]: [9] }, [0]);
  });

  it("does not turn category attribution into an unposted account movement", async () => {
    const expense = {
      ...leg("expense-leg", "expense", 50),
      account: { type: "EQUITY", equityAccountSubtype: null },
      transaction: { bookings: [{ accountId: "B" }] },
    };
    const report = await snapshot([expense], posted, {});
    checkAllocation(report, { [clearing]: [null, "unavailable"] }, [
      null,
      "unavailable",
    ]);
  });
  it("does not replay pre-period pending postings", async () => {
    const report = await snapshot(
      [leg("older", "A", -30, before), leg("current", "A", -50)],
      closing,
    );
    checkAllocation(
      report,
      { A: [-8, "partial"], [clearing]: [9, "partial"] },
      [1, "partial"],
    );
  });
  it("uses the posted account for credit-first clearing without assuming an outgoing leg", async () => {
    const report = await snapshot([leg("credit", "B", 50)], closing, {});
    checkAllocation(
      report,
      { B: [9, "partial"], [clearing]: [-9, "partial"] },
      [0, "partial"],
    );
  });
  it("applies a completed transfer before a later pending withdrawal from the same account", async () => {
    const received = new Date("2026-01-10");
    const report = await snapshot(
      [leg("pending", "B", -25)],
      closing,
      { A: 100 },
      [[leg("from", "A", -50, received), leg("to", "B", 50, received)]],
    );
    checkAllocation(
      report,
      { A: [-8, "partial"], B: [4, "partial"], [clearing]: [4.5, "partial"] },
      [0.5, "partial"],
      [-4, "partial"],
    );
  });
  it("retains a priced zero for clearing when posted legs offset", async () => {
    const report = await snapshot([
      leg("debit", "A", -50),
      leg("credit", "A", 50),
    ]);
    checkAllocation(report, { A: [0], [clearing]: [0] }, [0]);
  });
  it("retains offsetting posted amounts alongside an unpriced leg", async () => {
    const priced = new Date("2026-01-12");
    const report = await snapshot(
      [
        leg("out", "A", -20, priced),
        leg("in", "A", 20, priced),
        leg("missing", "A", -50),
      ],
      posted,
    );
    checkAllocation(report, { A: [0, "partial"], [clearing]: [0, "partial"] }, [
      0,
      "partial",
    ]);
  });
  it("replays a transfer completed in range through holdings and releases opening clearing once", async () => {
    const report = await snapshot([], closing, { B: 100 }, [
      [leg("first", "A", -50, before), leg("received", "B", 50)],
    ]);
    expect(report.stats.realizedGainLoss).toBe(0);
    checkAllocation(report, { B: [8, "partial"], [clearing]: [-8] }, [
      0,
      "partial",
    ]);
  });
});
