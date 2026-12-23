import { describe, it, expect, vi } from "vitest";
import { toMoney } from "../../../shared/money";
import { computePeriodCashFlow } from "../overview/period-cash-flow";
import {
  loadPeriodHistoryPointMetrics,
  loadPeriodOverview,
} from "../period-decimal-pipeline.test-support";
import type { Contribution } from "./contributions";
import { book, date, leg, expense } from "./report.test-support";

function asJanuary(january: ReturnType<typeof book>) {
  january.equityBookings = [];
  january.periodValue = "2026-01";
  january.selection = {
    ...january.selection,
    from: new Date("2026-01-01"),
    initialHoldingDate: new Date("2025-12-31"),
    to: new Date("2026-01-31"),
    queryEndExclusive: new Date("2026-02-01"),
    month: 0,
    periodValue: "2026-01",
    label: "Jan 2026",
  };
  return january;
}

async function mockExchangeRates(quoted: boolean) {
  const rates = await import("../../valuation.server");
  const january = quoted ? toMoney("0.8") : null;
  const rate = (day: Date) =>
    day.getUTCMonth() === 0 ? january : toMoney("0.9");
  const spot = vi
    .spyOn(rates, "getCurrencyExchangeRate")
    .mockImplementation(async ({ date }) => rate(date));
  const details = vi
    .spyOn(rates, "getCurrencyExchangeRateDetails")
    .mockImplementation(async ({ date }) => {
      const value = rate(date);
      return {
        rate: value,
        source: value === null ? "missing" : "timeSeries",
      };
    });
  return () => {
    spot.mockRestore();
    details.mockRestore();
  };
}

describe("Cash exchange fees", () => {
  it.each([{ fees: [2] }, { fees: [1, 1] }])(
    "keeps USD fees of $fees on the February settlement in Report and History",
    async ({ fees }) => {
      const transactions = [
        {
          id: "exchange",
          bookings: [
            leg("CHF", -100, new Date("2026-01-31")),
            leg("USD", 108, date, null, "USD"),
            ...fees.map((amount, i) =>
              leg("Fee" + i, amount, date, expense, "USD"),
            ),
          ],
        },
      ];
      const january = asJanuary(
        book(transactions, { CHF: [100, 0], USD: [0, 0, "USD"] }),
      );
      const february = book(transactions, {
        CHF: [0, 0],
        USD: [0, 108, "USD"],
      });
      const details: Contribution[] = [];
      for (const [baseData, movement, opening, closing] of [
        [january, 0, 100, 100],
        [february, -1.8, 100, 97.2],
      ] as const) {
        const args = { accountBookId: "book-1", baseData };
        const {
          stats,
          flowOfFunds: { cash },
        } = await loadPeriodOverview({
          ...args,
          collect: (c) => {
            if (c.scope === "cash" && c.kind === "source") details.push(c);
          },
        });
        expect(stats.cashFlow).toBe(movement);
        expect(
          (await loadPeriodHistoryPointMetrics(args)).cashFlow.toNumber(),
        ).toBe(movement);
        expect(cash).toMatchObject({
          movement,
          opening,
          closing,
          estimated: false,
          difference: 0,
          allocationDifference: 0,
        });
      }
      expect(
        details.map((c) => [
          c.accountId,
          c.amount.toNumber(),
          c.date,
          c.transactionId,
        ]),
      ).toEqual(
        fees.map((amount, i) => ["Fee" + i, -0.9 * amount, date, "exchange"]),
      );
    },
  );

  it.each([true, false])(
    "charges only the USD receipt for a two-sender exchange (January USD quote available: %s)",
    async (quoted) => {
      const sent = new Date("2026-01-31");
      const received = new Date("2026-02-05");
      const transactions = [
        {
          id: "exchange",
          bookings: [
            leg("Bank", -60, sent),
            leg("Savings", -40, sent),
            leg("USD", 108, received, null, "USD"),
            leg("Fee", 2, received, expense, "USD"),
          ],
        },
      ];
      const january = asJanuary(
        book(transactions, {
          Bank: [60, 0],
          Savings: [40, 0],
          USD: [0, 0, "USD"],
        }),
      );
      const february = book(transactions, {
        Bank: [0, 0],
        Savings: [0, 0],
        USD: [0, 108, "USD"],
      });
      const restoreRates = await mockExchangeRates(quoted);
      try {
        for (const [baseData, flow, closing] of [
          [january, 0, 100],
          [february, -1.8, 97.2],
        ] as const) {
          const sources: Contribution[] = [];
          const report = await loadPeriodOverview({
            baseData,
            accountBookId: "book-1",
            collect: (c) => {
              if (c.scope === "cash" && c.kind === "source") sources.push(c);
            },
          });
          expect(report.stats.cashFlow).toBe(flow);
          expect(report.cashFlowBreakdown.hierarchy).toMatchObject(
            flow === 0 ? [] : [{ id: "account:USD", amount: -1.8 }],
          );
          expect(report.flowOfFunds.cash).toMatchObject({
            opening: 100,
            closing,
            movement: flow,
            difference: 0,
            allocationDifference: 0,
            partial: false,
          });
          expect(sources).toMatchObject(
            flow === 0
              ? []
              : [{ accountId: "Fee", date: received, estimated: false }],
          );
          for (const id of ["Bank", "Savings", "USD"]) {
            const history = await loadPeriodHistoryPointMetrics({
              baseData,
              accountBookId: "book-1",
              metricScopeFilter: { metric: "cashFlow", scope: `account:${id}` },
            });
            expect(history.cashFlow.toNumber()).toBe(flow);
            expect(history.scopedMetricValue?.toNumber()).toBe(
              id === "USD" ? flow : 0,
            );
          }
        }
      } finally {
        restoreRates();
      }
    },
  );

  it("estimates a fee when multiple cash postings match its currency", async () => {
    const result = await computePeriodCashFlow({
      transactions: [
        {
          id: "exchange",
          bookings: [
            leg("Bank", -60),
            leg("Savings", -40),
            leg("USD", 108, date, null, "USD"),
            leg("Fee", 2, date, expense),
          ],
        },
      ],
      convertBookingToReference: async (b) =>
        b.currency === "CHF" ? b.value : b.value.times("0.9"),
    });
    expect(result.cashFlow.toNumber()).toBe(-2);
    expect(
      result.cashFlowAmountByAccountId.get("Bank")?.amount.toNumber(),
    ).toBe(-1.2);
    expect(
      result.cashFlowAmountByAccountId.get("Savings")?.amount.toNumber(),
    ).toBe(-0.8);
  });

  it("keeps a known fee when a different funding currency cannot be priced", async () => {
    const sent = new Date("2026-01-31");
    const result = await computePeriodCashFlow({
      transactions: [
        {
          id: "exchange",
          bookings: [
            leg("CHF", -60, sent),
            leg("EUR", -40, sent, null, "EUR"),
            leg("USD", 108, date, null, "USD"),
            leg("Fee", 2, date, expense, "USD"),
          ],
        },
      ],
      periodStart: new Date("2026-02-01"),
      convertBookingToReference: async (b) =>
        b.currency === "EUR"
          ? null
          : b.currency === "CHF"
            ? b.value
            : b.value.times("0.9"),
    });
    expect(result.skippedCount).toBe(1);
    expect(result.cashFlow.toNumber()).toBe(-1.8);
    expect(result.cashFlowAmountByAccountId.get("USD")?.amount.toNumber()).toBe(
      -1.8,
    );
  });
});
