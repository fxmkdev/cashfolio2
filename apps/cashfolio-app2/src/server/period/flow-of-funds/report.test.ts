import { describe, it, expect } from "vitest";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import { toMoney } from "../../../shared/money";
import type {
  PeriodBaseCashFlowTransaction,
  PeriodBaseData,
} from "../base-data/period-base-data-types";
import {
  createScenario,
  loadPeriodOverview,
  loadPeriodHistoryPointMetrics,
} from "../period-decimal-pipeline.test-support";
import { detailCollector } from "./contributions";

const date = new Date("2026-02-10");
function leg(
  id: string,
  value: number,
  day = date,
  subtype: EquityAccountSubtype | null = null,
  currency = "CHF",
) {
  return {
    id,
    value: toMoney(value),
    date: day,
    unit: Unit.CURRENCY,
    currency,
    cryptocurrency: null,
    symbol: null,
    tradeCurrency: null,
    account: {
      id,
      name: id,
      groupId: null,
      type: subtype ? AccountType.EQUITY : AccountType.BALANCE,
      isCashAccount: !subtype,
      equityAccountSubtype: subtype,
    },
  };
}
function book(
  transactions: PeriodBaseCashFlowTransaction[],
  balances: Record<string, [number, number, string?]>,
): PeriodBaseData {
  const base = createScenario();
  const entries = Object.entries(balances);
  const snapshot = (i: 0 | 1) =>
    entries.map(([accountId, values]) => ({
      accountId,
      rawBalance: toMoney(values[i]),
    }));
  return {
    ...base,
    baseAssetLiabilityAccounts: entries.map(([id, [, , currency]]) => ({
      ...base.baseAssetLiabilityAccounts[0]!,
      id,
      name: id,
      currency: currency ?? "CHF",
      unit: Unit.CURRENCY,
      symbol: null,
      tradeCurrency: null,
      isCashAccount: true,
      groupId: "group",
    })),
    allAccountGroups: [{ id: "group", name: "Group", parentGroupId: null }],
    flowOpening: { revision: "rev", balances: snapshot(0), clearing: [] },
    endOfPeriodRawBalances: snapshot(1),
    holdingAccountsResolved: [],
    holdingTransactions: [],
    initialHoldingBalances: [],
    equityBookings: transactions.flatMap((t) =>
      t.bookings.flatMap((b) =>
        b.account.equityAccountSubtype &&
        b.date >= base.selection.from &&
        b.date < base.selection.queryEndExclusive
          ? [
              {
                ...b,
                accountId: b.account.id,
                accountName: b.account.name,
                accountGroupId: null,
                equityAccountSubtype: b.account.equityAccountSubtype,
                transactionId: t.id,
              },
            ]
          : [],
      ),
    ),
    cashFlowTransactions: transactions,
    hasCashAccounts: true,
  };
}
const load = (baseData: PeriodBaseData) =>
  loadPeriodOverview({ accountBookId: "book-1", baseData });
const income = EquityAccountSubtype.INCOME,
  expense = EquityAccountSubtype.EXPENSE;
describe("Flow of Funds", () => {
  it("preserves both directions of a split and reconciles with both metric pipelines", async () => {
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
        {
          id: "refund",
          bookings: [leg("Bank", 20), leg("Tax", -20, date, expense)],
        },
      ],
      { Bank: [100, 920] },
    );
    const { collect, page } = detailCollector({
      accountBookId: "book-1",
      period: "2026-02",
      scope: "cash",
      kind: "source",
      accountId: "Tax",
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
        inflows: 1020,
        outflows: 200,
        movement: 820,
        afterFlow: 920,
        change: 820,
        closing: 920,
        difference: 0,
        allocationDifference: 0,
      });
      expect(scope.sources.find((n) => n.label === "Tax")).toMatchObject({
        inflows: 20,
        outflows: 200,
        movement: -180,
      });
    }
    expect(all.movement).toBe(stats.savings);
    expect(all.change).toBe(stats.totalReturn);
    expect(all.closing).toBe(stats.endOfPeriodNetWorth);
    expect(cash.movement).toBe(stats.cashFlow);
    expect(page().rows.map((r) => r.amount)).toEqual([20, -200]);
  });
  it("recognizes only the fee on a split transfer and releases clearing when settled", async () => {
    const transfer = (out: Date, arrive: Date) => [
      {
        id: "transfer",
        bookings: [
          leg("A", -102, out),
          leg("B", 100, arrive),
          leg("Fee", 2, out, expense),
        ],
      },
    ];
    const jan = new Date("2026-01-31"),
      mar = new Date("2026-03-01");
    for (const [out, arrive, opening, closing, net] of [
      [date, mar, 102, 100, -2],
      [jan, mar, 100, 100, 0],
      [jan, date, 100, 100, 0],
    ] as const) {
      const baseData = book(transfer(out, arrive), {
        A: [out === date ? 102 : 0, 0],
        B: [0, arrive === date ? 100 : 0],
      });
      const {
        flowOfFunds: { cash },
        stats,
      } = await load(baseData);
      const history = await loadPeriodHistoryPointMetrics({
        baseData,
        accountBookId: "book-1",
      });
      expect(cash).toMatchObject({
        opening,
        closing,
        movement: net,
        valuation: 0,
        difference: 0,
        allocationDifference: 0,
      });
      expect(stats.cashFlow).toBe(net);
      expect(history.cashFlow.toNumber()).toBe(net);
      expect(
        cash.allocation.accountStructure.find(
          (n) => n.label === "Transfer Clearing",
        ),
      ).toBeDefined();
    }
  });
  it("separates an explicit adjustment from Report and History Cash Flow", async () => {
    const baseData = book(
      [
        {
          id: "adjustment",
          bookings: [
            leg("A", 25),
            leg("GL", -25, date, EquityAccountSubtype.GAIN_LOSS),
          ],
        },
      ],
      { A: [100, 125] },
    );
    baseData.explicitCounterparts = [
      { transactionId: "adjustment", accountId: "A", accountName: "A" },
    ];
    const {
      flowOfFunds: { cash, all },
      stats,
    } = await load(baseData);
    for (const s of [cash, all])
      expect(s).toMatchObject({
        movement: 0,
        valuation: 25,
        change: 25,
        closing: 125,
        difference: 0,
      });
    expect(stats.cashFlow).toBe(0);
    expect(
      (
        await loadPeriodHistoryPointMetrics({
          baseData,
          accountBookId: "book-1",
        })
      ).cashFlow.toString(),
    ).toBe("0");
  });
  it("shows debt reduction and keeps the net-zero group drillable", async () => {
    const {
      flowOfFunds: { all, cash },
    } = await load(
      book([{ id: "pay", bookings: [leg("Bank", -100), leg("Loan", 100)] }], {
        Bank: [200, 100],
        Loan: [-500, -400],
      }),
    );
    for (const scope of [all, cash]) {
      expect(scope.sources).toEqual([]);
      for (const roots of Object.values(scope.allocation)) {
        expect(roots[0]?.movement).toBe(0);
        expect(roots[0]?.children.length).toBeGreaterThan(0);
      }
      expect(
        scope.allocation.accountStructure[0]?.children.find(
          (n) => n.label === "Loan",
        ),
      ).toMatchObject({ movement: 100, closing: -400 });
    }
  });
  it("separates exchange spread, fee and appreciation on existing foreign cash", async () => {
    const {
      flowOfFunds: { cash },
    } = await load(
      book(
        [
          {
            id: "fx",
            bookings: [
              leg("CHF", -102),
              leg("USD", 110, date, null, "USD"),
              leg("Fee", 2, date, expense),
            ],
          },
        ],
        { CHF: [102, 0], USD: [100, 210, "USD"] },
      ),
    );
    expect(cash).toMatchObject({
      opening: 182,
      closing: 189,
      movement: -2,
      valuation: 9,
      change: 7,
      allocationDifference: 0,
      difference: 0,
    });
  });
  it("attributes gross legs across settlement periods and flags ambiguous splits", async () => {
    const {
      flowOfFunds: { cash },
    } = await load(
      book(
        [
          {
            id: "pay",
            bookings: [
              leg("A", 200),
              leg("B", 600, new Date("2026-03-10")),
              leg("Salary", -1000, date, income),
              leg("Tax", 200, date, expense),
            ],
          },
        ],
        { A: [0, 200], B: [0, 0] },
      ),
    );
    expect(cash).toMatchObject({
      inflows: 250,
      outflows: 50,
      movement: 200,
      estimated: true,
      difference: 0,
    });
  });
  it("does not disguise an unexplained closing difference as a gain", async () => {
    const {
      flowOfFunds: { cash },
    } = await load(book([], { A: [100, 120] }));
    expect(cash).toMatchObject({
      opening: 100,
      closing: 120,
      movement: 0,
      valuation: 0,
      difference: 20,
    });
  });

  it("carries a credit-first transfer as a negative clearing position", async () => {
    const {
      flowOfFunds: { cash },
    } = await load(
      book(
        [
          {
            id: "reverse",
            bookings: [leg("A", 100), leg("B", -100, new Date("2026-03-01"))],
          },
        ],
        { A: [0, 100], B: [100, 100] },
      ),
    );
    expect(cash).toMatchObject({
      opening: 100,
      closing: 100,
      movement: 0,
      change: 0,
    });
    expect(
      cash.allocation.accountStructure.find(
        (n) => n.label === "Transfer Clearing",
      )?.closing,
    ).toBe(-100);
  });
  it("revalues foreign funds held in transit without a booking in the interval", async () => {
    const {
      flowOfFunds: { cash },
    } = await load(
      book(
        [
          {
            id: "foreign",
            bookings: [
              leg("A", -100, new Date("2026-01-14"), null, "USD"),
              leg("B", 100, new Date("2026-03-11"), null, "USD"),
            ],
          },
        ],
        { A: [0, 0, "USD"], B: [0, 0, "USD"] },
      ),
    );
    expect(cash).toMatchObject({
      opening: 80,
      closing: 90,
      movement: 0,
      valuation: 10,
      difference: 0,
    });
  });
  it("treats a purchase of an investment as a cash use and an internal reallocation for All Funds", async () => {
    const purchase = leg("Investment", 100);
    purchase.account.isCashAccount = false;
    const base = book(
      [{ id: "investment", bookings: [leg("Bank", -100), purchase] }],
      { Bank: [150, 50], Investment: [0, 100] },
    );
    base.baseAssetLiabilityAccounts[1]!.isCashAccount = false;
    const {
      flowOfFunds: { all, cash },
    } = await load(base);
    expect(all).toMatchObject({
      opening: 150,
      closing: 150,
      movement: 0,
      valuation: 0,
    });
    expect(cash).toMatchObject({
      opening: 150,
      closing: 50,
      movement: -100,
      outflows: 100,
    });
    expect(cash.sources[0]?.label).toBe("Investment");
  });
  it("does not count opening balances twice and revalues idle foreign cash", async () => {
    const base = book(
      [
        {
          id: "initial",
          bookings: [
            leg("A", 100, date, null, "USD"),
            leg(
              "Open",
              -100,
              date,
              EquityAccountSubtype.OPENING_BALANCES,
              "USD",
            ),
          ],
        },
      ],
      { A: [100, 100, "USD"] },
    );
    const {
      flowOfFunds: { cash },
    } = await load(base);
    expect(cash).toMatchObject({
      opening: 80,
      closing: 90,
      movement: 0,
      valuation: 10,
      inflows: 0,
      difference: 0,
    });
  });
  it("uses the same cent rounding as Savings and discloses an independent gross rounding difference", async () => {
    const {
      flowOfFunds: { all },
      stats,
    } = await load(
      book(
        [
          {
            id: "reversal",
            bookings: [
              leg("Bank", 0.01),
              leg("Salary", -0.005, date, income),
              leg("Refund", -0.005, date, expense),
            ],
          },
        ],
        { Bank: [0, 0.01] },
      ),
    );
    expect(all.movement).toBe(stats.savings);
    expect(all).toMatchObject({
      movement: 0,
      inflows: 0.01,
      sourceDifference: 0.01,
      valuation: 0,
    });
  });
});
