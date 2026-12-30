import { describe, expect, it, vi } from "vitest";
import { toMoney, type Money } from "../../../shared/money";
import { buildPeriodDisplay } from "../../../shared/reporting/period-display";
import {
  book,
  date,
  expense,
  income,
  leg,
  load,
} from "../flow-of-funds/report.test-support";
import type { PeriodBaseData } from "../base-data/period-base-data-types";

vi.mock("../../valuation/reference-conversion.server", () => ({
  convertBookingValueToReference: async ({
    currency,
    value,
  }: {
    currency: string;
    value: Money;
  }) => (currency === "XXX" ? null : value),
  getUnitToReferenceExchangeRate: async ({ date }: { date: Date }) =>
    date.getUTCFullYear() === 2026 ? null : toMoney(1),
}));

function fiveYears(base: PeriodBaseData) {
  base.periodValue = "5y-2026";
  base.selection = {
    ...base.selection,
    periodValue: base.periodValue,
    periodSpecifier: "multi-year",
    granularity: "multi-year",
    month: null,
    multiYear: { requestedYears: 5, yearCount: 5, monthCount: 60 },
    from: new Date("2022-01-01"),
    to: new Date("2026-12-31"),
    minPeriodDate: new Date("2022-01-01"),
    initialHoldingDate: new Date("2021-12-31"),
    queryEndExclusive: new Date("2027-01-01"),
  };
  return base;
}
describe("multi-year fund attribution", () => {
  it("preserves gross split outflows beside a missing withdrawal", async () => {
    const base = fiveYears(
      book(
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
            id: "missing",
            bookings: [
              leg("Other", -25, date, null, "XXX"),
              leg("Tax", 25, date, expense, "XXX"),
            ],
          },
          {
            id: "refund",
            bookings: [leg("Bank", 20), leg("Tax", -20, date, expense)],
          },
        ],
        { Bank: [0, 820], Other: [0, -25, "XXX"] },
      ),
    );
    for (const transaction of base.cashFlowTransactions)
      for (const b of transaction.bookings)
        if (b.account.id === "Tax") b.account.groupId = "group";
    for (const b of base.equityBookings)
      if (b.accountId === "Tax") b.accountGroupId = "group";
    const report = await load(base);
    const model = buildPeriodDisplay(report);
    expect(report.stats.cashFlow).toBe(820);
    expect(model.flow("cashFlow")).toMatchObject({
      value: 164,
      issue: "partial",
    });
    for (const scope of ["cash", "all"] as const) {
      const funds = report.flowOfFunds[scope];
      expect(funds).toMatchObject({
        inflows: 1020,
        outflows: 200,
        movement: 820,
      });
      expect(model.fundMovements(scope, funds)).toMatchObject({
        inflows: { value: 204, issue: undefined },
        outflows: { value: 40, issue: "partial" },
        movement: { value: 164, issue: "partial" },
      });
      for (const roots of Object.values(funds.sources)) {
        const group = roots.find((n) => n.id === "group:group")!;
        for (const node of [group, group.children[0]!]) {
          expect(model.fundMovements(scope, node)).toMatchObject({
            inflows: { value: 4, issue: undefined },
            outflows: { value: 40, issue: "partial" },
            movement: { value: -36, issue: "partial" },
          });
        }
      }
      const allocation = funds.allocation.accountStructure.find(
        (n) => n.id === "group:group",
      )!;
      expect(
        model.fundMovements(scope, allocation).movement.issue,
      ).toBeUndefined();
    }
  });

  it("carries a cash source warning through investment and class ancestors only", async () => {
    const loan = {
      ...leg("Loan", 50),
      account: {
        ...leg("Loan", 50).account,
        isCashAccount: false,
        groupId: "group",
      },
    };
    const base = fiveYears(
      book(
        [
          { id: "payment", bookings: [leg("Bank", -50), loan] },
          {
            id: "unpriced",
            bookings: [leg("Other", -50, date, null, "XXX"), loan],
          },
        ],
        { Bank: [50, 0], Other: [0, -50, "XXX"], Loan: [0, 100] },
      ),
    );
    base.baseAssetLiabilityAccounts.find(
      (a) => a.id === "Loan",
    )!.isCashAccount = false;
    const report = await load(base);
    const display = buildPeriodDisplay(report);
    const { sources, allocation } = report.flowOfFunds.cash;
    const asset = sources.assetClass[0]!;
    const investment = asset.children[0]!;
    for (const node of [asset, investment, investment.children[0]!]) {
      expect(display.fundMovements("cash", node)).toMatchObject({
        inflows: { value: 0, issue: undefined },
        outflows: { value: 10, issue: "partial" },
        movement: { value: -10, issue: "partial" },
      });
    }
    expect(allocation.assetClass[0]?.id).toBe(asset.id);
    expect(
      display.fundMovements("cash", allocation.assetClass[0]!).movement.issue,
    ).toBeUndefined();
  });

  it("flags both discarded gross sources when a split weight fails, preserving the net", async () => {
    const report = await load(
      fiveYears(
        book(
          [
            {
              id: "salary",
              bookings: [
                leg("Bank", 800),
                leg("Salary", -1000, date, income),
                leg("Tax", 200, date, expense, "XXX"),
              ],
            },
          ],
          { Bank: [0, 800] },
        ),
      ),
    );
    const cash = report.flowOfFunds.cash;
    const display = buildPeriodDisplay(report);
    expect(cash).toMatchObject({
      movement: 800,
      sourceDifference: -800,
      partial: true,
    });
    expect(display.fundMovements("cash", cash)).toMatchObject({
      inflows: { value: null },
      outflows: { value: null },
      movement: { value: 160, issue: undefined },
    });
    expect(display.flow("cashFlow")).toMatchObject({
      value: 160,
      issue: undefined,
    });
    for (const roots of Object.values(cash.sources)) {
      const tax = roots.find((n) => n.id === "account:Tax")!;
      expect(display.fundMovements("cash", tax)).toMatchObject({
        inflows: { value: 0, issue: undefined },
        outflows: { value: null },
        movement: { value: null },
      });
    }
  });
});

function holdingLeg(
  accountId: string,
  value: number,
  currency: string,
  id = accountId,
) {
  const b = leg(accountId, value, date, null, currency);
  return {
    ...b,
    id,
    accountId,
    accountType: b.account.type,
    equityAccountSubtype: null,
  };
}
function holdings() {
  const base = fiveYears(
    book([], { Sold: [0, 0, "XXX"], Bought: [0, 0, "USD"] }),
  );
  base.allAccountGroups = base.baseAssetLiabilityAccounts.map(({ id }) => ({
    id,
    name: id,
    parentGroupId: null,
  }));
  base.holdingAccountsResolved = base.baseAssetLiabilityAccounts.map((a) => {
    a.groupId = a.id;
    a.isCashAccount = false;
    return { ...a, unit: "CURRENCY" as const };
  });
  return base;
}
describe("multi-year holding attribution", () => {
  it("marks both legs of a discarded exchange and counts only the failed conversion", async () => {
    const base = holdings();
    base.holdingTransactions = [
      {
        id: "exchange",
        bookings: [
          holdingLeg("Sold", -10, "XXX"),
          holdingLeg("Bought", 8, "USD"),
        ],
      },
    ];
    const report = await load(base);
    const display = buildPeriodDisplay(report);
    expect(report.skippedBookingsCount).toBe(1);
    expect(report.convertedBookingsCount).toBe(1);
    expect(report.stats.gainsLosses).toBe(0);
    for (const id of ["Sold", "Bought"]) {
      for (const prefix of ["account", "group", "gain-loss-account"])
        expect(display.flow("gainsLosses", prefix + ":" + id).value).toBeNull();
    }
    const investments =
      report.accountBreakdownsByGrouping.assetClass.gainsLossesBreakdown
        .hierarchy[0]!.children;
    expect(investments).toHaveLength(2);
    for (const investment of investments)
      expect(display.gainLoss(investment).total.value).toBeNull();
  });
  it.each([true, false])(
    "distinguishes valued offsetting sales from an unpriced open lot (sales %s)",
    async (sales) => {
      const base = holdings();
      base.initialHoldingBalances = [
        { accountId: "Bought", rawBalance: toMoney(300) },
      ];
      if (sales)
        base.holdingTransactions = [110, 90].map((value, i) => ({
          id: "sale" + i,
          bookings: [
            holdingLeg("Bought", -100, "USD", "sell" + i),
            holdingLeg("Bank", value, "CHF", "cash" + i),
          ],
        }));
      const report = await load(base);
      const display = buildPeriodDisplay(report);
      expect(report.stats.realizedGainLoss).toBe(0);
      const expected = sales
        ? { value: 0, issue: "partial" }
        : { value: null, issue: "unavailable" };
      expect(display.flow("gainsLosses")).toMatchObject(expected);
      expect(display.flow("totalReturn")).toMatchObject(expected);
      for (const scope of [
        "account:Bought",
        "gain-loss-account:Bought",
        "group:Bought",
        "asset-class:unclassified",
      ])
        expect(display.flow("gainsLosses", scope)).toMatchObject(expected);
      for (const b of Object.values(report.accountBreakdownsByGrouping)) {
        expect(
          display.gainLoss(b.gainsLossesBreakdown.hierarchy[0]!),
        ).toMatchObject({
          realized: { value: 0, issue: undefined },
          unrealized: { value: null },
          total: expected,
        });
      }
    },
  );
});
