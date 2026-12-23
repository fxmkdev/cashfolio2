import { describe, it, expect } from "vitest";
import { defaultAssetClassIds } from "../../../shared/classification/asset-class";
import { book, date, income, leg, load } from "./report.test-support";

describe("Flow of Funds hierarchies", () => {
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
      expect(summary.sources).toMatchObject(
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
                  label: "Transfer Clearing / CHF",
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
