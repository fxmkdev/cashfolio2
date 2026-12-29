import { describe, it, expect } from "vitest";
import { EquityAccountSubtype } from "../../../.prisma-client/enums";
import { defaultAssetClassIds } from "../../../shared/classification/asset-class";
import { book, date, expense, income, leg, load } from "./report.test-support";

describe("Flow of Funds hierarchies", () => {
  it.each([
    [3000, 2000, { inflows: 3000, outflows: 2000, netWeight: "1000" }],
    [2000, 2000, { inflows: 2000, outflows: 2000, netWeight: "0" }],
    [1.004, 1.005, { inflows: 1, outflows: 1, netWeight: "-0.001" }],
  ] as const)(
    "nets reserve flows of %s in and %s out before rounding",
    async (received, paid, expected) => {
      const base = book(
        [received, -paid].map((amount, index) => {
          const reserve = leg("Reserve", -amount);
          reserve.account.isCashAccount = false;
          return {
            id: String(index),
            bookings: [leg("Bank", amount), reserve],
          };
        }),
        { Bank: [paid, received], Reserve: [received, paid] },
      );
      base.baseAssetLiabilityAccounts[1]!.isCashAccount = false;
      const {
        flowOfFunds: { cash },
      } = await load(base);
      const account = { label: "Reserve", ...expected };
      expect(cash).toMatchObject({
        inflows: expected.inflows,
        outflows: expected.outflows,
        difference: 0,
      });
      expect(cash.sources.accountStructure).toMatchObject([account]);
      expect(cash.sources.assetClass).toMatchObject([
        { label: "Unclassified", children: [{ children: [account] }] },
      ]);
    },
  );

  it("regroups a cash purchase while keeping its fee under expenses", async () => {
    const shares = leg("Shares", 100);
    const fee = leg("Fee", 2, date, expense);
    const base = book(
      [
        {
          id: "purchase",
          bookings: [
            leg("Bank", -102),
            {
              ...shares,
              account: {
                ...shares.account,
                isCashAccount: false,
                groupId: "group",
              },
            },
            { ...fee, account: { ...fee.account, groupId: "expenses" } },
          ],
        },
      ],
      { Bank: [150, 48], Shares: [0, 100] },
    );
    base.allAccountGroups.push({
      id: "expenses",
      name: "Expenses",
      parentGroupId: null,
    });
    const investment = base.baseAssetLiabilityAccounts[1]!;
    investment.isCashAccount = false;
    investment.assetClassId = defaultAssetClassIds.EQUITIES;
    const {
      flowOfFunds: { cash, all },
    } = await load(base);
    const purchase = {
      label: "Shares",
      outflows: 100,
      target: { kind: "source", accountId: "Shares" },
    };
    const expenses = {
      label: "Expenses",
      outflows: 2,
      children: [
        {
          label: "Fee",
          outflows: 2,
          target: { kind: "source", accountId: "Fee" },
        },
      ],
    };
    expect(cash.sources.accountStructure).toMatchObject([
      { label: "Group", children: [purchase] },
      expenses,
    ]);
    expect(cash.sources.assetClass).toMatchObject([
      expenses,
      {
        label: "Equities",
        outflows: 100,
        children: [
          {
            label: "CHF",
            children: [{ ...purchase, accountGroupPath: ["Group"] }],
          },
        ],
      },
    ]);
    expect(cash.movement).toBe(-102);
    expect(all.sources.assetClass).toEqual(all.sources.accountStructure);
    expect(all.movement).toBe(-2);
  });

  it("keeps offsetting gains and losses drillable under both groupings", async () => {
    const base = book(
      ["A", "B"].map((id, i) => {
        const value = i === 0 ? 25 : -25;
        return {
          id,
          bookings: [
            leg(id, value),
            leg("GL", -value, date, EquityAccountSubtype.GAIN_LOSS),
          ],
        };
      }),
      { A: [100, 125], B: [100, 75] },
    );
    base.explicitCounterparts = ["A", "B"].map((id) => ({
      transactionId: id,
      accountId: id,
      accountName: id,
    }));
    base.baseAssetLiabilityAccounts[0]!.assetClassId =
      defaultAssetClassIds.EQUITIES;
    const {
      flowOfFunds: { all, cash },
    } = await load(base);
    for (const { sources } of [all, cash]) {
      expect(sources.accountStructure).toMatchObject([
        { id: "valuation", valuation: 0, children: [{ label: "Group" }] },
      ]);
      expect(sources.assetClass).toMatchObject([
        {
          id: "valuation",
          valuation: 0,
          children: [
            { label: "Equities", valuation: 25 },
            { label: "Unclassified", valuation: -25 },
          ],
        },
      ]);
    }
  });

  it("keeps four sub-cent categories contributing a displayed cent", async () => {
    const ids = ["A", "B", "C", "D"];
    const {
      flowOfFunds: { all, cash },
    } = await load(
      book(
        [
          {
            id: "small",
            bookings: [
              leg("Bank", 0.006),
              ...ids.map((id) => leg(id, -0.0015, date, income)),
            ],
          },
        ],
        { Bank: [0, 0.006] },
      ),
    );
    for (const summary of [all, cash]) {
      expect(summary.inflows).toBe(0.01);
      expect(summary.sources.assetClass).toEqual(
        summary.sources.accountStructure,
      );
      expect(summary.sources.accountStructure).toMatchObject(
        ids.map((id) => ({
          label: id,
          inflows: 0,
          weights: { inflows: "0.0015", outflows: "0" },
          target: { kind: "source", accountId: id },
        })),
      );
    }
  });

  it.each([
    ["Cash", "Cash & Cash Equivalents"],
    ["Shares", "Unclassified"],
  ])(
    "classifies pooled CHF clearing from Cash at opening and %s at close",
    async (closingOrigin, expected) => {
      const base = book([], { Cash: [0, 0], Shares: [0, 0] });
      base.baseAssetLiabilityAccounts[0]!.assetClassId =
        defaultAssetClassIds.CASH_AND_CASH_EQUIVALENTS;
      base.baseAssetLiabilityAccounts[1]!.assetClassId =
        defaultAssetClassIds.EQUITIES;
      function bucket(origin: string, amount: number, day: Date) {
        const booking = leg(origin, -amount, day);
        return {
          ...booking,
          unitKey: "currency:CHF",
          unitLabel: "CHF",
          unitType: "currency" as const,
          isNonReferenceUnit: false,
          rawBalance: booking.value,
          bookings: [{ ...booking, originatingAccountIds: [origin] }],
        };
      }
      base.flowOpening!.clearing = [
        bucket("Cash", 100, new Date("2026-01-31")),
      ];
      base.transferClearingUnitBuckets = [bucket(closingOrigin, 200, date)];
      const {
        flowOfFunds: { all },
      } = await load(base);
      expect(all.allocation.assetClass).toMatchObject([
        {
          label: expected,
          opening: 100,
          closing: 200,
          movement: 100,
          children: [
            {
              children: [
                {
                  label: "CHF",
                  opening: 100,
                  closing: 200,
                },
              ],
            },
          ],
        },
      ]);
    },
  );
});
