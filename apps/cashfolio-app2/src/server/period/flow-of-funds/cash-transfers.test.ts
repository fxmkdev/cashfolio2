import { describe, it, expect, vi } from "vitest";
import { toMoney } from "../../../shared/money";
import {
  computePeriodCashFlow,
  type CashActivity,
} from "../overview/period-cash-flow";
import { loadPeriodHistoryPointMetrics } from "../period-decimal-pipeline.test-support";
import { allocateCash } from "./cash-allocation";
import { scopeState, row } from "./hierarchy";
import { book, date, leg, expense, load } from "./report.test-support";

describe("Cash exchanges with incomplete market data", () => {
  it.each(["withdrawal", "exchange"])(
    "does not revalue withdrawn cash when the %s quote is missing",
    async (kind) => {
      const rates = await import("../../valuation/rate-lookups.server");
      const lookup = vi
        .spyOn(rates, "getCurrencyExchangeRate")
        .mockImplementation(async ({ date: day }) =>
          day.getTime() === date.getTime()
            ? null
            : toMoney(day.getUTCMonth() === 0 ? "0.8" : "0.9"),
        );
      try {
        const otherLegs =
          kind === "withdrawal"
            ? [leg("Rent", 100, date, expense, "USD")]
            : [leg("CHF", 85), leg("Fee", 1, date, expense, "EUR")];
        const received = kind === "exchange" ? 85 : 0;
        const {
          flowOfFunds: { cash },
        } = await load(
          book(
            [
              {
                id: kind,
                bookings: [leg("USD", -100, date, null, "USD"), ...otherLegs],
              },
            ],
            { USD: [100, 0, "USD"], CHF: [0, received] },
          ),
        );
        expect(cash).toMatchObject({
          partial: true,
          opening: 80,
          closing: received,
          movement: 0,
          valuation: 0,
          change: 0,
          difference: received - 80,
        });
        expect(cash.sources).toEqual({ accountStructure: [], assetClass: [] });
      } finally {
        lookup.mockRestore();
      }
    },
  );

  it.each([true, false])(
    "preserves the separately paid USD fee account's gain (exchange-day EUR quote available: %s)",
    async (quoted) => {
      const rates = await import("../../valuation/rate-lookups.server");
      const lookup = vi
        .spyOn(rates, "getCurrencyExchangeRate")
        .mockImplementation(async ({ sourceCurrency, date: day }) => {
          if (
            !quoted &&
            sourceCurrency === "EUR" &&
            day.getTime() === date.getTime()
          )
            return null;
          if (sourceCurrency === "USD")
            return toMoney(day.getUTCMonth() === 0 ? "0.8" : "0.9");
          return toMoney(1);
        });
      try {
        const {
          flowOfFunds: { cash },
        } = await load(
          book(
            [
              {
                id: "separate-fee",
                bookings: [
                  leg("CHF", -60),
                  leg("EUR", -40, date, null, "EUR"),
                  leg("GBP", 100, date, null, "GBP"),
                  leg("USD", -2, date, null, "USD"),
                  leg("Fee", 2, date, expense, "USD"),
                ],
              },
            ],
            {
              CHF: [60, 0],
              EUR: [40, 0, "EUR"],
              GBP: [0, 100, "GBP"],
              USD: [100, 98, "USD"],
            },
          ),
        );
        expect(cash.partial).toBe(!quoted);
        const accounts = cash.allocation.accountStructure[0]!.children;
        expect(accounts.find((n) => n.label === "USD")).toMatchObject({
          opening: 80,
          movement: -1.8,
          valuation: 10,
          change: 8.2,
          closing: 88.2,
        });
        expect(cash).toMatchObject({
          movement: -1.8,
          valuation: 10,
          change: 8.2,
          difference: 0,
        });
      } finally {
        lookup.mockRestore();
      }
    },
  );

  it("charges a withheld fee on receipt even without an earlier destination quote", async () => {
    const transactions = [
      {
        id: "exchange",
        bookings: [
          leg("CHF", -100, new Date("2026-01-31")),
          leg("USD", 108, date, null, "USD"),
          leg("Fee", 2, date, expense, "USD"),
        ],
      },
    ];
    const january = await computePeriodCashFlow({
      transactions,
      periodEndExclusive: new Date("2026-02-01"),
      convertBookingToReference: async (b) =>
        b.currency === "CHF" ? b.value : null,
    });
    expect(january.skippedCount).toBe(0);
    expect(january.cashFlow.toNumber()).toBe(0);

    const baseData = book(transactions, { CHF: [0, 0], USD: [0, 108, "USD"] });
    const {
      flowOfFunds: { cash },
      stats,
    } = await load(baseData);
    const history = await loadPeriodHistoryPointMetrics({
      accountBookId: "book-1",
      baseData,
    });
    expect(stats.cashFlow).toBe(-1.8);
    expect(history.cashFlow.toNumber()).toBe(-1.8);
    expect(cash).toMatchObject({
      opening: 100,
      closing: 97.2,
      movement: -1.8,
      outflows: 1.8,
      valuation: -1,
      difference: 0,
      allocationDifference: 0,
      estimated: false,
    });
  });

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
