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
  const rates = await import("../../valuation/rate-lookups.server");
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

async function checkFeeSettlement(
  baseData: ReturnType<typeof book>,
  feeAccount: string,
  received: Date,
  flow: number,
  opening: number,
  closing: number,
) {
  const args = { accountBookId: "book-1", baseData };
  const sources: Contribution[] = [];
  const report = await loadPeriodOverview({
    ...args,
    collect: (c) => {
      if (c.scope === "cash" && c.kind === "source") sources.push(c);
    },
  });
  expect(report.stats.cashFlow).toBe(flow);
  expect(report.cashFlowBreakdown.hierarchy).toMatchObject(
    flow === 0 ? [] : [{ id: "account:" + feeAccount, amount: flow }],
  );
  expect(report.flowOfFunds.cash).toMatchObject({
    opening,
    closing,
    movement: flow,
    difference: 0,
    allocationDifference: 0,
    sourceDifference: 0,
    partial: false,
  });
  expect(
    sources.map((c) => [c.accountId, c.date, c.amount.toNumber(), c.estimated]),
  ).toEqual(flow === 0 ? [] : [["Fee", received, flow, false]]);
  for (const id of baseData.baseAssetLiabilityAccounts.map((a) => a.id)) {
    const metrics = await loadPeriodHistoryPointMetrics({
      ...args,
      metricScopeFilter: { metric: "cashFlow", scope: `account:${id}` },
    });
    expect(metrics.cashFlow.toNumber()).toBe(flow);
    expect(metrics.scopedMetricValue?.toNumber()).toBe(
      id === feeAccount ? flow : 0,
    );
  }
  return report.flowOfFunds.cash;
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

  it("keeps a separately paid commission on its own account and date", async () => {
    const transactions = [
      {
        id: "separate-fee",
        bookings: [
          leg("USD", -100, new Date("2026-01-31"), null, "USD"),
          leg("EUR", 90, date, null, "EUR"),
          leg("CHF", -2),
          leg("Fee", 2, date, expense),
        ],
      },
    ];
    const january = asJanuary(
      book(transactions, {
        USD: [100, 0, "USD"],
        EUR: [0, 0, "EUR"],
        CHF: [2, 2],
      }),
    );
    const february = book(transactions, {
      USD: [0, 0, "USD"],
      EUR: [0, 90, "EUR"],
      CHF: [2, 0],
    });
    for (const [baseData, flow, opening, closing] of [
      [january, 0, 92, 82],
      [february, -2, 82, 81],
    ] as const) {
      const cash = await checkFeeSettlement(
        baseData,
        "CHF",
        date,
        flow,
        opening,
        closing,
      );
      expect(cash.estimated).toBe(false);
    }
  });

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
          await checkFeeSettlement(
            baseData,
            "USD",
            received,
            flow,
            100,
            closing,
          );
        }
      } finally {
        restoreRates();
      }
    },
  );

  it.each([true, false])(
    "settles fees in both currencies on their own posting dates (January USD quote available: %s)",
    async (quoted) => {
      const sent = new Date("2026-01-31");
      const transactions = [
        {
          id: "two-fees",
          bookings: [
            leg("CHF", -102, sent),
            // The fee is booked in February, but the CHF account paid it in January.
            leg("Sending fee", 2, date, expense),
            leg("USD", 108, date, null, "USD"),
            leg("Receiving fee", 2, date, expense, "USD"),
          ],
        },
      ];
      const january = asJanuary(
        book(transactions, { CHF: [102, 0], USD: [0, 0, "USD"] }),
      );
      const february = book(transactions, {
        CHF: [0, 0],
        USD: [0, 108, "USD"],
      });
      const restore = await mockExchangeRates(quoted);
      try {
        for (const [baseData, account, fee, day, flow, closing] of [
          [january, "CHF", "Sending fee", sent, -2, 100],
          [february, "USD", "Receiving fee", date, -1.8, 97.2],
        ] as const) {
          const args = { accountBookId: "book-1", baseData };
          const details: Contribution[] = [];
          const report = await loadPeriodOverview({
            ...args,
            collect: (c) => {
              if (c.scope === "cash" && c.kind === "source") details.push(c);
            },
          });
          expect(report.stats.cashFlow).toBe(flow);
          expect(report.flowOfFunds.cash).toMatchObject({
            movement: flow,
            outflows: -flow,
            closing,
            estimated: false,
            partial: false,
            difference: 0,
            allocationDifference: 0,
            sourceDifference: 0,
          });
          expect(
            details.map((c) => [
              c.accountId,
              c.date,
              c.amount.toNumber(),
              c.estimated,
            ]),
          ).toEqual([[fee, day, flow, false]]);
          const history = await loadPeriodHistoryPointMetrics({
            ...args,
            metricScopeFilter: {
              metric: "cashFlow",
              scope: `account:${account}`,
            },
          });
          expect(history.cashFlow.toNumber()).toBe(flow);
          expect(history.scopedMetricValue?.toNumber()).toBe(flow);
        }
      } finally {
        restore();
      }
    },
  );

  it("retains gross contributions when a fee and rebate offset on the same exchange leg", async () => {
    const report = await loadPeriodOverview({
      accountBookId: "book-1",
      baseData: book(
        [
          {
            id: "fee-refund",
            bookings: [
              leg("CHF", -100),
              leg("USD", 110, date, null, "USD"),
              leg("Fee", 2, date, expense, "USD"),
              leg("Refund", -2, date, expense, "USD"),
            ],
          },
        ],
        { CHF: [100, 0], USD: [0, 110, "USD"] },
      ),
    });
    const { cash } = report.flowOfFunds;
    expect(cash).toMatchObject({
      inflows: 1.8,
      outflows: 1.8,
      movement: 0,
      valuation: -1,
      closing: 99,
      estimated: false,
      difference: 0,
      sourceDifference: 0,
    });
    expect(cash.sources.accountStructure).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: "Fee", outflows: 1.8 }),
        expect.objectContaining({ label: "Refund", inflows: 1.8 }),
      ]),
    );
  });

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
