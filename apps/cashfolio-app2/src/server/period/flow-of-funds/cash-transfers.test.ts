import { describe, it, expect } from "vitest";
import { toMoney } from "../../../shared/money";
import {
  computePeriodCashFlow,
  type CashActivity,
} from "../overview/period-cash-flow";
import { allocateCash } from "./cash-allocation";
import { scopeState, row } from "./hierarchy";
import { book, date, leg, expense } from "./report.test-support";

describe("Cash exchanges with incomplete market data", () => {
  it("preserves a known commission without a destination rate", async () => {
    const result = await computePeriodCashFlow({
      transactions: [
        {
          id: "exchange",
          bookings: [
            leg("CHF", -102),
            leg("USD", 110, date, null, "USD"),
            leg("Fee", 2, date, expense),
          ],
        },
      ],
      convertBookingToReference: async (b) =>
        b.currency === "CHF" ? b.value : null,
    });
    expect(result.cashFlow.toNumber()).toBe(-2);
    expect(result.skippedCount).toBe(0);
  });
  it("carries the sent value without requiring a second quote for the sending currency", async () => {
    const settlement = new Date("2026-02-12");
    const scope = scopeState();
    const activities: CashActivity[] = [];
    const convert = async (b: {
      currency: string | null;
      date: Date;
      value: ReturnType<typeof toMoney>;
    }) => {
      if (b.currency === "CHF") return b.value;
      return b.date === date ? b.value.times(0.8) : null;
    };
    await computePeriodCashFlow({
      transactions: [
        {
          id: "exchange",
          bookings: [
            leg("USD", -100, date, null, "USD"),
            leg("CHF", 79, settlement),
          ],
        },
      ],
      convertBookingToReference: convert,
      onActivity: (a) => activities.push(a),
    });
    const accounts = book([], {
      USD: [100, 0, "USD"],
      CHF: [0, 79],
    }).baseAssetLiabilityAccounts;
    for (const account of accounts)
      row(scope.allocation, account, "ledger").opening = toMoney(
        account.id === "USD" ? 80 : 0,
      );
    await allocateCash({
      activities,
      scope,
      accounts,
      incomplete: new Set(),
      start: date,
      end: new Date("2026-03-01"),
      openingDate: new Date("2026-02-09"),
      closingDate: new Date("2026-02-28"),
      openingRaw: new Map([["USD", toMoney(100)]]),
      convert,
    });
    expect(scope.partial).toBe(false);
    expect(scope.allocation.get("USD")?.amounts.movement.toNumber()).toBe(-80);
    expect(scope.allocation.get("USD")?.amounts.valuation.toNumber()).toBe(0);
    expect(scope.allocation.get("CHF")?.amounts.movement.toNumber()).toBe(80);
    expect(scope.allocation.get("CHF")?.amounts.valuation.toNumber()).toBe(-1);
  });
});
