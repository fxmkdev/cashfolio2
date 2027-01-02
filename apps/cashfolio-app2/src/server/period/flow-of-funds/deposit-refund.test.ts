import { expect, it } from "vitest";
import { loadPeriodOverview } from "../period-decimal-pipeline.test-support";
import { detailCollector } from "./contributions";
import { book, date, leg, load, income, expense } from "./report.test-support";

function depositBook(includePayment: boolean) {
  function deposit(amount: number, day = date) {
    const booking = leg("Deposit", amount, day);
    booking.account.isCashAccount = false;
    return booking;
  }
  const returned = new Date("2026-02-12");
  const payment = { id: "deposit", bookings: [leg("Bank", -20), deposit(20)] };
  const baseData = book(
    [
      {
        id: "salary",
        bookings: [
          leg("Bank", 800),
          leg("Salary", -1000, date, income),
          leg("Tax", 200, date, expense),
        ],
      },
      ...(includePayment ? [payment] : []),
      {
        id: "refund",
        bookings: [leg("Bank", 20, returned), deposit(-20, returned)],
      },
    ],
    {
      Bank: [includePayment ? 100 : 80, 900],
      Deposit: [includePayment ? 0 : 20, 0],
    },
  );
  baseData.baseAssetLiabilityAccounts.find(
    (a) => a.id === "Deposit",
  )!.isCashAccount = false;
  return baseData;
}

it("settles a prior-period deposit as a cash inflow without changing savings", async () => {
  const {
    stats,
    flowOfFunds: { all, cash },
  } = await load(depositBook(false));
  expect(stats).toMatchObject({
    income: 1000,
    expenses: 200,
    savings: 800,
    cashFlow: 820,
  });
  expect(all).toMatchObject({
    opening: 100,
    movement: 800,
    closing: 900,
    difference: 0,
  });
  expect(cash).toMatchObject({
    opening: 80,
    movement: 820,
    closing: 900,
    difference: 0,
  });
});

it("keeps a deposit refund out of income and expenses while reconciling both scopes", async () => {
  const baseData = depositBook(true);
  const { collect, page } = detailCollector({
    accountBookId: "book-1",
    period: "2026-02",
    scope: "cash",
    kind: "source",
    accountId: "Deposit",
    revision: "rev",
    page: 0,
  });
  const {
    flowOfFunds: { all, cash },
    stats,
  } = await loadPeriodOverview({
    accountBookId: "book-1",
    baseData,
    collect,
  });
  for (const scope of [all, cash]) {
    expect(scope).toMatchObject({
      opening: 100,
      inflows: scope === cash ? 1020 : 1000,
      outflows: scope === cash ? 220 : 200,
      movement: 800,
      afterFlow: 900,
      change: 800,
      closing: 900,
      difference: 0,
      allocationDifference: 0,
    });
    const tax = scope.sources.accountStructure.find((n) => n.label === "Tax");
    expect(tax?.netWeight).toBeUndefined();
    expect(tax).toMatchObject({
      inflows: 0,
      outflows: 200,
      movement: -200,
    });
  }
  expect(stats).toMatchObject({ income: 1000, expenses: 200, savings: 800 });
  expect(
    cash.sources.accountStructure.find((n) => n.label === "Deposit"),
  ).toMatchObject({
    inflows: 20,
    outflows: 20,
    movement: 0,
  });
  expect(all.movement).toBe(stats.savings);
  expect(all.change).toBe(stats.totalReturn);
  expect(all.closing).toBe(stats.endOfPeriodNetWorth);
  expect(cash.movement).toBe(stats.cashFlow);
  expect(page().rows.map((r) => r.amount)).toEqual([20, -20]);
});
