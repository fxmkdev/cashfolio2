import { englishReportT } from "@/shared/reporting/report-test-support";
import { describe, expect, it } from "vitest";
import { buildReportPageStats } from "./-report-page-stats";

function createFormatter(prefix: string): Intl.NumberFormat {
  return {
    format: (value: number) => `${prefix}:${value.toFixed(2)}`,
  } as Intl.NumberFormat;
}

describe("buildReportPageStats", () => {
  it("uses em dash savings rate when income is zero", () => {
    const result = buildReportPageStats(
      {
        overview: {
          hasCashAccounts: true,
          stats: {
            totalReturn: 100,
            savings: 80,
            cashFlow: 70,
            income: 0,
            expenses: 20,
            gainsLosses: 20,
            realizedGainLoss: 13,
            unrealizedGainLoss: 7,
            endOfPeriodNetWorth: 1000,
            endOfPeriodAssets: 1200,
            endOfPeriodLiabilities: 200,
          },
        } as never,
        currencyFormatter: createFormatter("CHF"),
        savingsRateFormatter: createFormatter("PCT"),
      },
      englishReportT,
    );

    const savingsCard = result.statCards.find((card) => card.id === "savings");
    const gainsLossesCard = result.statCards.find(
      (card) => card.id === "gainsLosses",
    );

    expect(savingsCard?.secondaryValue).toBe("—");
    expect(gainsLossesCard?.label).toBe("Gain");
    expect(result.statCards.map((card) => card.id)).toEqual([
      "totalReturn",
      "savings",
      "cashFlow",
      "income",
      "expenses",
      "gainsLosses",
    ]);
  });

  it("labels negative gains/losses as losses with red value", () => {
    const result = buildReportPageStats(
      {
        overview: {
          hasCashAccounts: true,
          stats: {
            totalReturn: -5,
            savings: -30,
            cashFlow: -25,
            income: 100,
            expenses: 130,
            gainsLosses: -10,
            realizedGainLoss: -7,
            unrealizedGainLoss: -3,
            endOfPeriodNetWorth: -50,
            endOfPeriodAssets: 500,
            endOfPeriodLiabilities: 550,
          },
        } as never,
        currencyFormatter: createFormatter("CHF"),
        savingsRateFormatter: createFormatter("PCT"),
      },
      englishReportT,
    );

    const gainsLossesCard = result.statCards.find(
      (card) => card.id === "gainsLosses",
    );
    const liabilitiesCard = result.endOfPeriodStatCards.find(
      (card) => card.id === "liabilities",
    );
    const cashFlowCard = result.statCards.find(
      (card) => card.id === "cashFlow",
    );

    expect(gainsLossesCard).toMatchObject({
      label: "Loss",
      valueColor: "red",
    });
    expect(gainsLossesCard?.secondaryValue).toBeUndefined();
    expect(liabilitiesCard?.valueColor).toBe("red");
    expect(cashFlowCard).toMatchObject({
      label: "Cash Flow",
      valueColor: "red",
      value: "CHF:-25.00",
    });
  });

  it("shows a dash for cash flow when no cash accounts are configured", () => {
    const result = buildReportPageStats(
      {
        overview: {
          hasCashAccounts: false,
          stats: {
            totalReturn: 100,
            savings: 80,
            cashFlow: 0,
            income: 100,
            expenses: 20,
            gainsLosses: 20,
            realizedGainLoss: 13,
            unrealizedGainLoss: 7,
            endOfPeriodNetWorth: 1000,
            endOfPeriodAssets: 1200,
            endOfPeriodLiabilities: 200,
          },
        } as never,
        currencyFormatter: createFormatter("CHF"),
        savingsRateFormatter: createFormatter("PCT"),
      },
      englishReportT,
    );

    const cashFlowCard = result.statCards.find(
      (card) => card.id === "cashFlow",
    );

    expect(cashFlowCard).toMatchObject({
      label: "Cash Flow",
      valueColor: "dimmed",
      value: "—",
    });
  });

  it("shows a dash for cash flow when cash account availability is missing", () => {
    const result = buildReportPageStats(
      {
        overview: {
          stats: {
            totalReturn: 100,
            savings: 80,
            cashFlow: 70,
            income: 100,
            expenses: 20,
            gainsLosses: 20,
            realizedGainLoss: 13,
            unrealizedGainLoss: 7,
            endOfPeriodNetWorth: 1000,
            endOfPeriodAssets: 1200,
            endOfPeriodLiabilities: 200,
          },
        } as never,
        currencyFormatter: createFormatter("CHF"),
        savingsRateFormatter: createFormatter("PCT"),
      },
      englishReportT,
    );

    const cashFlowCard = result.statCards.find(
      (card) => card.id === "cashFlow",
    );

    expect(cashFlowCard).toMatchObject({
      label: "Cash Flow",
      valueColor: "dimmed",
      value: "—",
    });
  });
});
