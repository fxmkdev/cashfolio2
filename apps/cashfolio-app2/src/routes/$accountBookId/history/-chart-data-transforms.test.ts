import { describe, expect, test } from "vitest";
import {
  addRollingAverageMetricToChartData,
  mapHistoryPointsToChartData,
  rebaseHistoryChartDataCumulativeToVisibleRange,
} from "./-chart-options";
import { getHistoryChartRange } from "./-chart-data";
import { createHistoryPoint } from "./-chart-test-helpers";

describe("getHistoryChartRange", () => {
  test.each([
    ["month", "2026-02", "2026-03", "2026-02-28", "2026-03-01"],
    ["year", "2025", "2026", "2025-12-31", "2026-01-01"],
  ] as const)(
    "shows the preceding close when the selected %s just started",
    (periodMode, first, last, previousClose, start) => {
      const chartData = mapHistoryPointsToChartData(
        [first, last].map((periodValue) =>
          createHistoryPoint({
            periodValue,
            periodLabel: periodValue,
            periodEndDate: periodValue === last ? start : previousClose,
            totalReturn: 1,
            savings: 1,
            income: 1,
            expenses: 0,
            gainsLosses: 0,
          }),
        ),
      );
      const range = getHistoryChartRange({
        chartData,
        selectedMetric: "netWorth",
        periodMode,
        selection: {
          start: Date.parse(start),
          end: Date.parse(start),
          flow: { first, last, ratioX: { start: 0.6, end: 1 } },
        },
      });
      expect(range?.start.value).toBe(Date.parse(previousClose));
      expect(range?.end.value).toBe(Date.parse(start));
    },
  );
});

describe("rebaseHistoryChartDataCumulativeToVisibleRange", () => {
  test.each([
    {
      start: BigInt(Date.parse("2026-02-01")),
      end: BigInt(Date.parse("2026-03-01")),
    },
    {
      start: { value: new Date("2026-02-01"), groupPercentage: 0 },
      end: { value: BigInt(Date.parse("2026-03-01")), groupPercentage: 1 },
    },
  ])("rebases with v14 zoom boundaries (case %#)", (visibleRangeX) => {
    const chartData = mapHistoryPointsToChartData(
      ["2026-01", "2026-02", "2026-03"].map((periodValue) =>
        createHistoryPoint({
          periodValue,
          periodLabel: periodValue,
          income: 10,
          totalReturn: 10,
          savings: 10,
          expenses: 0,
          gainsLosses: 0,
        }),
      ),
    );

    expect(
      rebaseHistoryChartDataCumulativeToVisibleRange({
        chartData,
        visibleRangeX,
        selectedMetric: "income",
      }).map((datum) => datum.cumulativeMetric),
    ).toEqual([0, 10, 20]);
  });

  test("ignores bigint boundaries outside safe timestamp precision", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        income: 10,
        totalReturn: 10,
        savings: 10,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);
    expect(
      rebaseHistoryChartDataCumulativeToVisibleRange({
        chartData,
        visibleRangeX: { start: 2n ** 100n },
        selectedMetric: "income",
      })[0].cumulativeMetric,
    ).toBe(10);
  });

  test("rebases cumulative values to visible range", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 100,
        savings: 40,
        income: 120,
        expenses: 80,
        gainsLosses: 60,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: -25,
        savings: -5,
        income: 90,
        expenses: 95,
        gainsLosses: -20,
      }),
      createHistoryPoint({
        periodValue: "2026-03",
        periodLabel: "March 2026",
        totalReturn: 10,
        savings: 3,
        income: 80,
        expenses: 77,
        gainsLosses: 7,
      }),
    ]);

    expect(
      rebaseHistoryChartDataCumulativeToVisibleRange({
        chartData,
        visibleRangeX: {
          start: new Date("2026-02-01T00:00:00.000Z"),
          end: new Date("2026-03-01T00:00:00.000Z"),
        },
        selectedMetric: "income",
      }),
    ).toEqual([
      expect.objectContaining({ periodValue: "2026-01", cumulativeMetric: 0 }),
      expect.objectContaining({ periodValue: "2026-02", cumulativeMetric: 90 }),
      expect.objectContaining({
        periodValue: "2026-03",
        cumulativeMetric: 170,
      }),
    ]);
  });

  test("treats partially overlapping periods as visible for rebasing", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 0,
        savings: 0,
        income: 100,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: 0,
        savings: 0,
        income: 50,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);

    const result = rebaseHistoryChartDataCumulativeToVisibleRange({
      chartData,
      visibleRangeX: {
        start: new Date("2026-01-15T00:00:00.000Z"),
        end: new Date("2026-02-15T00:00:00.000Z"),
      },
      selectedMetric: "income",
    });

    expect(result[0]).toEqual(
      expect.objectContaining({ cumulativeMetric: 100 }),
    );
    expect(result[1]).toEqual(
      expect.objectContaining({ cumulativeMetric: 150 }),
    );
  });

  test("falls back to full-range rebasing for invalid visible-range values", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 0,
        savings: 0,
        income: 10,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: 0,
        savings: 0,
        income: 20,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);

    const result = rebaseHistoryChartDataCumulativeToVisibleRange({
      chartData,
      visibleRangeX: { start: "not-a-date", end: Number.POSITIVE_INFINITY },
      selectedMetric: "income",
    });

    expect(result).toEqual([
      expect.objectContaining({ cumulativeMetric: 10 }),
      expect.objectContaining({ cumulativeMetric: 30 }),
    ]);
  });
});

describe("addRollingAverageMetricToChartData", () => {
  test("includes the same period for the first plotted rolling-average point", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 10,
        savings: 10,
        income: 10,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: 30,
        savings: 30,
        income: 30,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);

    const result = addRollingAverageMetricToChartData({
      chartData,
      selectedMetric: "income",
      periodMode: "month",
    });

    expect(result[0]).toEqual(
      expect.objectContaining({
        rollingAverageMetric: 10,
      }),
    );
  });

  test("omits rolling-average point for current period", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 10,
        savings: 10,
        income: 10,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: 20,
        savings: 20,
        income: 20,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-03",
        periodLabel: "March 2026",
        periodEndDate: "2026-03-17",
        totalReturn: 30,
        savings: 30,
        income: 30,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);

    const result = addRollingAverageMetricToChartData({
      chartData,
      selectedMetric: "income",
      periodMode: "month",
    });

    expect(result.at(-1)).toEqual(
      expect.objectContaining({
        rollingAverageMetric: null,
      }),
    );
  });

  test("includes the same period in the rolling window for plotted points", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 10,
        savings: 10,
        income: 10,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: 30,
        savings: 30,
        income: 30,
        expenses: 0,
        gainsLosses: 0,
      }),
      createHistoryPoint({
        periodValue: "2026-03",
        periodLabel: "March 2026",
        totalReturn: 50,
        savings: 50,
        income: 50,
        expenses: 0,
        gainsLosses: 0,
      }),
    ]);

    const result = addRollingAverageMetricToChartData({
      chartData,
      selectedMetric: "income",
      periodMode: "month",
    });

    expect(result[1]).toEqual(
      expect.objectContaining({
        rollingAverageMetric: 20,
      }),
    );
  });

  test("uses trailing 12-month window in monthly mode", () => {
    const periodValues = [
      "2025-01",
      "2025-02",
      "2025-03",
      "2025-04",
      "2025-05",
      "2025-06",
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
      "2026-01",
      "2026-02",
    ];
    const chartData = mapHistoryPointsToChartData(
      periodValues.map((periodValue, index) =>
        createHistoryPoint({
          periodValue,
          periodLabel: `Period ${index + 1}`,
          totalReturn: 0,
          savings: 0,
          income: index + 1,
          expenses: 0,
          gainsLosses: 0,
        }),
      ),
    );

    const result = addRollingAverageMetricToChartData({
      chartData,
      selectedMetric: "income",
      periodMode: "month",
    });

    expect(result.at(-1)?.rollingAverageMetric).toBe(8.5);
    expect(result[12]).toEqual(
      expect.objectContaining({
        rollingAverageMetric: 7.5,
      }),
    );
  });

  test("uses trailing 5-year window in yearly mode", () => {
    const chartData = mapHistoryPointsToChartData(
      Array.from({ length: 7 }, (_, index) =>
        createHistoryPoint({
          periodValue: String(2020 + index),
          periodLabel: String(2020 + index),
          totalReturn: 0,
          savings: 0,
          income: (index + 1) * 10,
          expenses: 0,
          gainsLosses: 0,
        }),
      ),
    );

    const result = addRollingAverageMetricToChartData({
      chartData,
      selectedMetric: "income",
      periodMode: "year",
    });

    expect(result.at(-1)?.rollingAverageMetric).toBe(50);
    expect(result[5]).toEqual(
      expect.objectContaining({
        rollingAverageMetric: 40,
      }),
    );
  });

  test("does not add rolling-average values for balance metrics", () => {
    const chartData = mapHistoryPointsToChartData([
      createHistoryPoint({
        periodValue: "2026-01",
        periodLabel: "January 2026",
        totalReturn: 0,
        savings: 0,
        income: 0,
        expenses: 0,
        gainsLosses: 0,
        netWorth: 50,
      }),
      createHistoryPoint({
        periodValue: "2026-02",
        periodLabel: "February 2026",
        totalReturn: 0,
        savings: 0,
        income: 0,
        expenses: 0,
        gainsLosses: 0,
        netWorth: 60,
      }),
    ]);

    const result = addRollingAverageMetricToChartData({
      chartData,
      selectedMetric: "netWorth",
      periodMode: "month",
    });

    expect(result).toEqual(chartData);
  });
});
