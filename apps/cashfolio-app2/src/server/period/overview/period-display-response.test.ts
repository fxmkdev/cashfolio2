import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import { toMoney } from "../../../shared/money";
import {
  cleanupOverview,
  convertBookingValueToReference,
  getPeriodOverview,
  isEquityBookingQuery,
  prisma,
  resetOverview,
  transactionFilterIncludes,
  getUnitToReferenceExchangeRate,
} from "./period-overview.test-support";

function booking(
  id: string,
  value: number,
  type = "EXPENSE",
  currency = "EUR",
  accountId = id,
) {
  return {
    id,
    transactionId: id,
    value,
    date: new Date("2025-12-31"),
    unit: "CURRENCY",
    currency,
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    account: {
      id: accountId,
      name: accountId,
      groupId: "group",
      equityAccountSubtype: type,
    },
  };
}
function read(bookings: ReturnType<typeof booking>[], period = "5y-2025") {
  prisma.booking.findMany.mockImplementation(async (args) => {
    if (isEquityBookingQuery(args)) return bookings;
    return bookings
      .filter(
        (b) =>
          b.account.equityAccountSubtype === "GAIN_LOSS" &&
          transactionFilterIncludes(args.where.transactionId, b.id),
      )
      .map((b) => ({
        transactionId: b.id,
        accountId: b.account.id,
        account: { name: b.account.name },
      }));
  });
  return getPeriodOverview({ data: { accountBookId: "book", period } });
}
function account(id: string, currency = "EUR") {
  return {
    id,
    name: id,
    groupId: "group",
    unit: "CURRENCY",
    currency,
    type: "BALANCE",
    isCashAccount: true,
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
  };
}
describe("multi-year overview display", () => {
  beforeEach(() => {
    resetOverview();
    vi.setSystemTime(new Date("2026-07-15"));
    prisma.accountBook.findUniqueOrThrow.mockResolvedValue({
      classificationSchemes: [],
      referenceCurrency: "EUR",
      startDate: new Date("2015-01-01"),
    });
    prisma.accountGroup.findMany.mockResolvedValue([
      { id: "group", name: "Group", parentGroupId: null },
    ]);
    prisma.account.findMany.mockResolvedValue([]);
    convertBookingValueToReference.mockImplementation(
      async ({ currency, value }) =>
        currency === "XXX" ? null : toMoney(value),
    );
  });
  afterEach(cleanupOverview);
  it("keeps a missing February expense unavailable through a partial March cutoff", async () => {
    vi.setSystemTime(new Date("2026-03-28"));
    const result = await read(
      [
        {
          ...booking("lost", 10, "EXPENSE", "XXX"),
          date: new Date("2026-02-10"),
        },
      ],
      "ytd",
    );
    expect(result.flowValuation).toBeUndefined();
    expect(result.historyFlowValuation?.expenses).toEqual({
      total: "unavailable",
      "group:group": "unavailable",
      "account:lost": "unavailable",
    });
  });
  it("separates mixed pricing from measured zeros in partial Yearly scopes", async () => {
    vi.setSystemTime(new Date("2026-03-28"));
    const result = await read(
      [
        booking("food", 20),
        booking("missing", 5, "EXPENSE", "XXX", "food"),
        booking("a", 15, "EXPENSE", "EUR", "offset"),
        booking("b", -15, "EXPENSE", "EUR", "offset"),
        booking("gain", 10, "GAIN_LOSS", "XXX"),
      ].map((b) => ({ ...b, date: new Date("2026-02-10") })),
      "ytd",
    );
    expect(result.historyFlowValuation?.expenses).toEqual({
      total: "partial",
      "group:group": "partial",
      "account:food": "partial",
    });
    expect(result.historyScopeTotals?.expenses["account:offset"]).toBe(0);
    expect(result.historyFlowValuation?.gainsLosses).toMatchObject({
      total: "unavailable",
      "gain-loss-account:gain": "unavailable",
    });
    for (const grouping of Object.values(result.accountBreakdownsByGrouping))
      expect(grouping.gainsLossesBreakdown.hierarchy).toEqual([]);
  });
  it("uses actual totals for the weighted savings rate, not mean yearly rates", async () => {
    const first = [
      booking("salary1", -10000, "INCOME"),
      booking("costs1", 9000),
    ].map((b) => ({ ...b, date: new Date("2024-12-31") }));
    const result = await read([
      ...first,
      booking("salary2", -30000, "INCOME"),
      booking("costs2", 21000),
    ]);
    const model = buildPeriodDisplay(result, "monthlyAverage");
    expect(model.savingsRate).toBe(0.25);
    expect(model.flow("savings")).toMatchObject({
      value: 166.67,
      total: 10000,
      divisor: 60,
    });
    expect(model.flow("cashFlow").value).toBeNull();
    expect(result.stats.cashFlow).toBe(0);
  });
  it("retains the signed table and original chart, including a silent year and zero net activity", async () => {
    const result = await read([
      booking("groceries", 36000),
      booking("repair", 1200),
      booking("refund", -60),
      booking("a", 1, "EXPENSE", "EUR", "offset"),
      booking("b", -1, "EXPENSE", "EUR", "offset"),
    ]);
    const annual = buildPeriodDisplay(result);
    const monthly = buildPeriodDisplay(result, "monthlyAverage");
    expect(annual.flow("expenses", "account:groceries").value).toBe(7200);
    expect(monthly.flow("expenses", "account:groceries").value).toBe(600);
    expect(annual.flow("expenses", "account:repair").value).toBe(240);
    expect(monthly.flow("expenses", "account:repair").value).toBe(20);
    expect(monthly.flow("expenses", "account:refund").value).toBe(-1);
    expect(monthly.flow("expenses", "account:offset").value).toBe(0);
    expect(monthly.flow("savings").value).toBe(-619);
    expect(monthly.savingsRate).toBeNull();
    const rows = monthly.table("expenses", result.expenseBreakdown);
    expect(rows[0]?.children.map((c) => c.display.value)).toEqual([
      600, 20, 0, -1,
    ]);
    expect(
      monthly.overview.expenseBreakdown.tableHierarchy?.[0]?.children.map(
        (c) => c.amount,
      ),
    ).toEqual([36000, 1200, 0, -60]);
    expect(
      monthly.overview.expenseBreakdown.hierarchy[0]?.children,
    ).toHaveLength(2);
    expect(monthly.overview.expenseBreakdown.hasHiddenAmountDiscrepancy).toBe(
      true,
    );
  });
  it("divides groups, leaves and pinned totals independently in both groupings", async () => {
    prisma.account.findMany.mockResolvedValue([account("a"), account("b")]);
    const result = await read(
      [
        booking("a", -1, "GAIN_LOSS"),
        booking("b", -1, "GAIN_LOSS"),
        booking("x", 1),
        booking("y", 1),
      ],
      "3y-2025",
    );
    const model = buildPeriodDisplay(result);
    expect(model.flow("expenses", "group:group").value).toBe(0.67);
    expect(model.flow("expenses", "account:x").value).toBe(0.33);
    expect(model.flow("expenses", "account:y").value).toBe(0.33);
    expect(model.flow("gainsLosses").value).toBe(0.67);
    for (const { gainsLossesBreakdown } of Object.values(
      result.accountBreakdownsByGrouping,
    )) {
      const root = gainsLossesBreakdown.hierarchy[0]!;
      expect(model.gainLoss(root).total.value).toBe(0.67);
      const parent = root.children[0]?.account ? root : root.children[0]!;
      expect(model.flow("gainsLosses", parent.id).value).toBe(0.67);
      expect(
        parent.children.map((c) => model.flow("gainsLosses", c.id).value),
      ).toEqual([0.33, 0.33]);
    }
    expect(model.flow("cashFlow").value).toBe(0);
  });
  it("distinguishes partial and unavailable scopes including an account with mixed rates", async () => {
    const result = await read([
      booking("ok", 1200),
      booking("missing", 10, "EXPENSE", "XXX", "ok"),
      booking("lost", 10, "EXPENSE", "XXX"),
      booking("salary", -100, "INCOME", "XXX"),
      booking("gain", 10, "GAIN_LOSS", "XXX"),
    ]);
    const model = buildPeriodDisplay(result);
    expect(result.skippedBookingsCount).toBe(4);
    for (const scope of ["total", "group:group", "account:ok"])
      expect(model.flow("expenses", scope)).toMatchObject({
        issue: "partial",
        value: 240,
        divisor: 5,
      });
    expect(model.flow("expenses", "account:lost").value).toBeNull();
    expect(model.flow("income").value).toBeNull();
    expect(model.savingsRate).toBeNull();
    expect(model.flow("savings")).toMatchObject({
      issue: "partial",
      value: -240,
    });
    expect(model.flow("gainsLosses").value).toBeNull();
    expect(
      model.flow("gainsLosses", "gain-loss-account:gain").value,
    ).toBeNull();
    expect(model.flow("totalReturn")).toMatchObject({
      issue: "partial",
      value: -240,
    });
    expect(result.stats.totalReturn).toBe(-1200);
    for (const roots of Object.values(result.flowOfFunds.all.sources)) {
      const parent = roots.find((n) => n.id === "group:group")!;
      const ok = parent.children.find((n) => n.id === "account:ok")!;
      expect(model.fundMovements("all", ok)).toMatchObject({
        inflows: { value: 0, issue: undefined },
        outflows: { value: 240, issue: "partial" },
        movement: { value: -240, issue: "partial" },
      });
      expect(model.fundMovements("all", parent)).toMatchObject({
        inflows: { value: null, issue: "unavailable" },
        outflows: { value: 240, issue: "partial" },
        movement: { value: -240, issue: "partial" },
      });
    }
    expect(model.fundMovements("all", result.flowOfFunds.all)).toMatchObject({
      inflows: { value: null, issue: "unavailable" },
      outflows: { value: 240, issue: "partial" },
      movement: { value: -240, issue: "partial" },
    });
  });
  it.each([false, true])(
    "distinguishes unpriced cash from a valued zero (offsets %s)",
    async (offsets) => {
      const bank = account("bank");
      const missing = account("missing");
      prisma.account.findMany.mockResolvedValue([bank, missing]);
      const cash = (
        id: string,
        value: number,
        acct: ReturnType<typeof account>,
        currency = "EUR",
      ) => ({
        id,
        bookings: [
          { ...booking(id, value, "EXPENSE", currency), account: acct },
        ],
      });
      prisma.transaction.findMany.mockImplementation(
        async ({ select, where }) =>
          select.bookings.select.account?.select?.isCashAccount &&
          where.AND?.length === 2
            ? [
                cash("missing", -100, missing, "XXX"),
                ...(offsets
                  ? [cash("in", 100, bank), cash("out", -100, bank)]
                  : []),
              ]
            : [],
      );
      const report = await read([]);
      const model = buildPeriodDisplay(report);
      expect(model.flow("cashFlow", "account:missing").value).toBeNull();
      expect(model.flow("cashFlow", "group:group")).toMatchObject({
        value: offsets ? 0 : null,
        issue: offsets ? "partial" : "unavailable",
      });
      expect(model.flow("cashFlow").value).toBe(offsets ? 0 : null);
      expect(model.flow("savings")).toMatchObject({
        value: 0,
        issue: undefined,
      });
      expect(report.historyScopeTotals?.cashFlow).not.toHaveProperty(
        "account:missing",
      );
      if (offsets)
        expect(report.historyScopeTotals?.cashFlow["account:bank"]).toBe(0);
    },
  );
  it("retains realized gains when the closing quote is unavailable", async () => {
    prisma.account.findMany.mockResolvedValue([account("fx", "USD")]);
    getUnitToReferenceExchangeRate.mockImplementation(async ({ date }) =>
      date.getUTCFullYear() === 2025 ? null : toMoney(1),
    );
    prisma.booking.groupBy.mockResolvedValue([
      { accountId: "fx", _sum: { value: 20 } },
    ]);
    const report = await read([booking("fx", -60, "GAIN_LOSS")]);
    const model = buildPeriodDisplay(report);
    for (const grouping of Object.values(report.accountBreakdownsByGrouping)) {
      const root = grouping.gainsLossesBreakdown.hierarchy[0]!;
      expect(model.gainLoss(root)).toMatchObject({
        realized: { value: 12, issue: undefined },
        unrealized: { value: null, issue: "unavailable" },
        total: { value: 12, issue: "partial" },
      });
      expect(model.flow("gainsLosses", root.id)).toEqual(
        model.gainLoss(root).total,
      );
    }
  });
  it("retains non-cash offsets without counting idle accounts or valuation-only postings", async () => {
    const ids = ["loan", "idle", "adjusted"];
    prisma.account.findMany.mockResolvedValue(
      ids.map((id) => ({
        ...account(id),
        isCashAccount: false,
      })),
    );
    prisma.booking.groupBy.mockImplementation(async ({ where, _count }) => {
      const opening = where.date.lt.getUTCFullYear() === 2021;
      return ids.map((accountId, i) => ({
        accountId,
        _sum: { value: 0 },
        ...(_count && { _count: { _all: opening ? 3 : [5, 3, 5][i] } }),
      }));
    });
    const report = await read([
      booking("up", -50, "GAIN_LOSS", "EUR", "adjusted"),
      booking("down", 50, "GAIN_LOSS", "EUR", "adjusted"),
    ]);
    const model = buildPeriodDisplay(report);
    for (const roots of Object.values(report.flowOfFunds.all.allocation)) {
      const leaf = roots[0]!.children[0]!;
      const accounts = leaf.children.length
        ? leaf.children
        : roots[0]!.children;
      expect(accounts.map((row) => row.id)).toEqual(["account:loan"]);
      expect(model.fundMovements("all", accounts[0]!).movement).toMatchObject({
        value: 0,
        issue: undefined,
      });
    }
  });

  it("keeps a missing holding rate separate from the valued income", async () => {
    prisma.account.findMany.mockResolvedValue([account("fx", "USD")]);
    getUnitToReferenceExchangeRate.mockResolvedValue(null);
    prisma.booking.groupBy.mockResolvedValue([
      { accountId: "fx", _sum: { value: 20 } },
    ]);
    const model = buildPeriodDisplay(
      await read([booking("salary", -500, "INCOME")]),
    );
    expect(model.flow("gainsLosses", "account:fx").value).toBeNull();
    expect(model.flow("income")).toMatchObject({
      issue: undefined,
      value: 100,
    });
    expect(model.flow("totalReturn")).toMatchObject({
      issue: "partial",
      value: 100,
    });
  });
});
