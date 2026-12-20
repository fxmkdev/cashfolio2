import { describe, expect, test } from "vitest";
import {
  mapHistoryPointsToChartData,
  prependOpeningBalanceChartDatum,
} from "./-chart-options";
import { getHistoryChartRange } from "./-chart-data";
import { createHistoryPoint } from "./-chart-test-helpers";

describe("mapHistoryPointsToChartData", () => {
  test("maps history points to chart datum shape with UTC bounds", () => {
    expect(
      mapHistoryPointsToChartData([
        createHistoryPoint({
          periodValue: "2026-01",
          periodLabel: "January 2026",
          totalReturn: 10,
          savings: 7,
          cashFlow: 6,
          income: 11,
          expenses: 4,
          gainsLosses: 3,
          assets: 150,
          liabilities: 40,
          netWorth: 110,
        }),
      ]),
    ).toEqual([
      {
        periodValue: "2026-01",
        periodLabel: "January 2026",
        periodStart: new Date("2026-01-01T00:00:00.000Z"),
        periodEndExclusive: new Date("2026-02-01T00:00:00.000Z"),
        periodMetricDate: new Date("2026-01-31T00:00:00.000Z"),
        totalReturn: 10,
        savings: 7,
        cashFlow: 6,
        income: 11,
        expenses: 4,
        gainsLosses: 3,
        assets: 150,
        liabilities: 40,
        netWorth: 110,
        cumulativeMetric: 0,
        rollingAverageMetric: null,
      },
    ]);
  });

  test("preserves net worth zero as a real balance point", () => {
    expect(
      mapHistoryPointsToChartData([
        createHistoryPoint({
          periodValue: "2026-01",
          periodLabel: "January 2026",
          totalReturn: 0,
          savings: 0,
          income: 0,
          expenses: 0,
          gainsLosses: 0,
          assets: 10,
          liabilities: 10,
          netWorth: 0,
        }),
      ]),
    ).toEqual([
      expect.objectContaining({
        netWorth: 0,
      }),
    ]);
  });

  test("skips points with invalid period values", () => {
    expect(
      mapHistoryPointsToChartData([
        createHistoryPoint({
          periodValue: "2026-01",
          periodLabel: "January 2026",
          totalReturn: 10,
          savings: 7,
          income: 11,
          expenses: 4,
          gainsLosses: 3,
        }),
        createHistoryPoint({
          periodValue: "invalid-period",
          periodLabel: "Invalid",
          totalReturn: 12,
          savings: 9,
          income: 14,
          expenses: 5,
          gainsLosses: 3,
        }),
      ]),
    ).toEqual([
      expect.objectContaining({
        periodValue: "2026-01",
        cumulativeMetric: 0,
      }),
    ]);
  });
});

describe("prependOpeningBalanceChartDatum", () => {
  test("prepends opening-balance point for area metrics", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 10,
        savings: 7,
        income: 11,
        expenses: 4,
        gainsLosses: 3,
        assets: 120,
        liabilities: 40,
        netWorth: 80,
      }),
    ]);

    const result = prependOpeningBalanceChartDatum({
      chartData,
      selectedMetric: "assets",
      openingBalancePoint: {
        date: "2025-12-31T00:00:00.000Z",
        label: "Opening Balance",
        assets: 100,
        liabilities: 35,
        netWorth: 65,
      },
    });

    expect(result[0]).toEqual(
      expect.objectContaining({
        periodLabel: "Opening Balance",
        periodStart: new Date("2025-12-31T00:00:00.000Z"),
        assets: 100,
        liabilities: 35,
        netWorth: 65,
      }),
    );
    expect(result).toHaveLength(2);
  });

  test("does not prepend opening-balance point for bar metrics", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 10,
        savings: 7,
        income: 11,
        expenses: 4,
        gainsLosses: 3,
      }),
    ]);

    const result = prependOpeningBalanceChartDatum({
      chartData,
      selectedMetric: "savings",
      openingBalancePoint: {
        date: "2025-12-31T00:00:00.000Z",
        label: "Opening Balance",
        assets: 100,
        liabilities: 35,
        netWorth: 65,
      },
    });

    expect(result).toEqual(chartData);
  });

  test("prepends opening balance when it is after periodStart but before period end", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        periodEndDate: "2026-01-31T00:00:00.000Z",
        totalReturn: 1,
        savings: 1,
        income: 1,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);

    const result = prependOpeningBalanceChartDatum({
      chartData,
      selectedMetric: "assets",
      openingBalancePoint: {
        date: "2026-01-15T00:00:00.000Z",
        label: "Opening Balance",
        assets: 10,
        liabilities: 5,
        netWorth: 5,
      },
    });

    expect(result[0]).toEqual(
      expect.objectContaining({
        periodLabel: "Opening Balance",
        periodMetricDate: new Date("2026-01-15T00:00:00.000Z"),
      }),
    );
    expect(result).toHaveLength(2);
  });
});

describe("switching the first flow bar to a balance range", () => {
  test.each([
    ["month", "2026-05", "2026-06", "2026-05-01", "2026-05-14", "2026-05-31"],
    ["month", "2026-05", "2026-06", "2026-05-01", "2026-05-01", "2026-05-31"],
    ["year", "2024", "2025", "2024-01-01", "2024-05-14", "2024-12-31"],
    ["year", "2024", "2025", "2024-01-01", "2024-01-01", "2024-12-31"],
  ] as const)(
    "uses the first %s close for %s through %s (case %#)",
    (periodMode, first, last, start, opening, close) => {
      const points = [first, last].map((periodValue) =>
        createHistoryPoint({
          periodValue,
          periodLabel: periodValue,
          totalReturn: 1,
          savings: 1,
          income: 1,
          expenses: 0,
          gainsLosses: 0,
        }),
      );
      const chartData = prependOpeningBalanceChartDatum({
        chartData: mapHistoryPointsToChartData(points),
        selectedMetric: "netWorth",
        openingBalancePoint: {
          date: opening,
          label: "Opening Balance",
          assets: 10,
          liabilities: 5,
          netWorth: 5,
        },
      });
      const range = getHistoryChartRange({
        chartData,
        selectedMetric: "netWorth",
        periodMode,
        selection: {
          start: Date.parse(start),
          end: Date.parse(start),
          flow: { first, last, ratioX: { start: 0, end: 0.4 } },
        },
      });
      expect(range?.start.value).toBe(Date.parse(opening));
      expect(range?.end.value).toBe(Date.parse(close));
    },
  );
});
