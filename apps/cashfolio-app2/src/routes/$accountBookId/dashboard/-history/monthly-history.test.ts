import { yearlySummary } from "./yearly-history";
import { historySummary } from "./summary";
import { historyBatch, olderBook } from "./card.story-fixtures";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { DEFAULT_THEME } from "@mantine/core";
import { describe, expect, it } from "vitest";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { historyMetricOptions } from "@/shared/reporting/history-metric";
import {
  earlierAverageRange,
  matchesReportHistory,
  reportHasStarted,
  reportHistoryOptions,
  reportHistoryWindow,
  singleMonthHistoryRange,
} from "./monthly-history";

describe("singleMonthHistoryRange", () => {
  it.each([
    ["2026-02-28", "2020-01-01", "2025-03-01", 12, "2026-03", undefined],
    [
      "2026-03-17",
      "2020-01-01",
      "2025-04-01",
      12,
      undefined,
      { from: "2025-03-01", to: "2025-03-31" },
    ],
    ["2026-03-17", "2025-03-10", "2025-04-01", 12, undefined, undefined],
    ["2026-03-17", "2026-02-10", "2026-02-10", 2, undefined, undefined],
    ["2026-03-17", "2026-03-17", "2026-03-17", 1, undefined, undefined],
  ] as const)(
    "shows history through %s for a book opened %s",
    (to, minBookingDate, from, pageSize, before, earlier) => {
      const periodDateRange = singleMonthHistoryRange({
        periodDateRange: { from: to.slice(0, 7) + "-01", to },
        minBookingDate,
      });
      expect(periodDateRange).toEqual({ from, to });
      expect(
        reportHistoryWindow({ periodDateRange, currentMonthValue: "2026-03" }),
      ).toEqual({ pageSize, before });
      expect(earlierAverageRange({ periodDateRange, minBookingDate })).toEqual(
        earlier,
      );
    },
  );
});

describe("earlierAverageRange", () => {
  const periodDateRange = { from: "2026-01-01", to: "2026-04-21" };
  it.each([
    ["2026-01-15", "2025-01-01", 12],
    ["2026-04-21", "2025-04-01", 9],
    ["2026-04-30", "2025-05-01", 8],
    ["2026-12-30", "2025-12-01", 1],
  ])("fills the months before the report ending %s", (to, from, pageSize) => {
    const range = earlierAverageRange({
      periodDateRange: { ...periodDateRange, to },
      minBookingDate: "2020-01-01",
    });
    expect(range).toEqual({ from, to: "2025-12-31" });
    expect(
      reportHistoryWindow({
        periodDateRange: range!,
        currentMonthValue: "2026-12",
      }),
    ).toEqual({ before: "2026-01", pageSize });
  });

  it.each([
    ["2025-10-01", "2025-10-01"],
    ["2025-10-02", "2025-11-01"],
  ])(
    "starts at the first complete month after opening on %s",
    (minBookingDate, from) => {
      expect(earlierAverageRange({ periodDateRange, minBookingDate })).toEqual({
        from,
        to: "2025-12-31",
      });
    },
  );

  it.each([
    ["2025-01-01", "2025-12-31", "2021-01-01"],
    ["2025-04-01", "2026-03-31", "2021-01-01"],
    ["2026-01-01", "2026-04-21", "2025-12-15"],
    ["2026-02-15", "2026-04-21", "2026-02-15"],
  ])(
    "needs no additional history for %s through %s (book starts %s)",
    (from, to, minBookingDate) => {
      expect(
        earlierAverageRange({ periodDateRange: { from, to }, minBookingDate }),
      ).toBeUndefined();
    },
  );
});

describe("reportHistoryWindow", () => {
  it.each([
    ["2025-07-01", "2026-06-30", 12, "2026-07"],
    ["2026-03-15", "2026-06-30", 4, "2026-07"],
    ["2026-06-15", "2026-06-30", 1, "2026-07"],
    ["2024-01-01", "2024-12-31", 12, "2025-01"],
    ["2025-05-01", "2025-12-31", 8, "2026-01"],
    ["2026-01-01", "2026-09-15", 9, undefined],
    ["2026-05-01", "2026-09-15", 5, undefined],
    ["2026-09-01", "2026-09-01", 1, undefined],
    // On September 1, the report may end on August 31.
    ["2026-01-01", "2026-08-31", 8, "2026-09"],
  ] as const)("requests only %s through %s", (from, to, pageSize, before) => {
    expect(
      reportHistoryWindow({
        periodDateRange: {
          from: from + "T00:00:00.000Z",
          to: to + "T00:00:00.000Z",
        },
        currentMonthValue: "2026-09",
      }),
    ).toEqual({ pageSize, before });
  });
});

describe("matchesReportHistory", () => {
  const overview = {
    bookRevision: "rev",
    referenceCurrency: "CHF",
    periodDateRange: {
      from: "2024-02-01T00:00:00.000Z",
      to: "2024-03-12T00:00:00.000Z",
    },
    minBookingDate: "2024-02-14T00:00:00.000Z",
  };
  const feb = {
    periodValue: "2024-02",
    periodEndDate: "2024-02-29T00:00:00.000Z",
  };
  const mar = {
    periodValue: "2024-03",
    periodEndDate: overview.periodDateRange.to,
  };
  const batch = {
    revision: "rev",
    referenceCurrency: "CHF",
    points: [feb, mar],
  };
  it("accepts the same book snapshot, leap month and partial final month", () => {
    expect(matchesReportHistory(overview, batch)).toBe(true);
  });
  it.each([
    { revision: "changed" },
    { referenceCurrency: "EUR" },
    { points: [mar] },
    { points: [feb, feb] },
    { points: [{ ...feb, periodEndDate: "2024-02-28" }, mar] },
    { points: [feb, { ...mar, periodEndDate: "2024-03-13" }] },
    { points: [] },
  ])("rejects mismatched history %j", (change) => {
    expect(matchesReportHistory(overview, { ...batch, ...change })).toBe(false);
  });
  it("permits an empty year before the book started", () => {
    expect(
      matchesReportHistory(
        { ...overview, minBookingDate: "2025-01-01T00:00:00.000Z" },
        { ...batch, points: [] },
      ),
    ).toBe(true);
  });
  it("ignores the opening month's point until the cutoff reaches the book start", () => {
    const opening = {
      ...overview,
      periodDateRange: { from: "2024-03-01", to: mar.periodEndDate },
      minBookingDate: "2024-03-13",
    };
    const firstMonth = { ...batch, points: [mar] };
    expect(reportHasStarted(opening)).toBe(false);
    expect(matchesReportHistory(opening, firstMonth)).toBe(false);
    const firstDay = { ...opening, minBookingDate: "2024-03-12" };
    expect(reportHasStarted(firstDay)).toBe(true);
    expect(matchesReportHistory(firstDay, firstMonth)).toBe(true);
  });
});

describe("reportHistoryOptions", () => {
  const chartSettings = {
    locale: "en-US" as const,
    currencyFormatter: new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }),
    colors: getDashboardChartThemeColors({
      theme: DEFAULT_THEME,
      isDarkMode: false,
    }),
  };
  const baseline = { type: "line", value: 0, lineDash: [5, 5] };
  const dotted = { type: "line", lineDash: "dot" };
  it("shows the final month's unpriced total for a category priced in an earlier month", () => {
    const [january, february] = historyBatch.points;
    const result = historySummary(
      {
        ...olderBook,
        selectedGranularity: "month",
        periodDateRange: { from: "2026-02-01", to: "2026-02-28" },
        flowValuation: undefined,
      },
      [
        january,
        { ...february, expenses: 0, valuation: { expenses: "unavailable" } },
      ],
      "expenses",
      historyBatch.scopeOptions.expenses[1],
    );
    expect(result).toMatchObject({ total: 0, issue: "unavailable" });
  });
  it.each([
    ["unavailable", 0, null, "— · Valuation unavailable"],
    ["partial", 600, 600, "$600.00 · Partial Data"],
    [undefined, 0, 0, "$0.00"],
  ] as const)(
    "keeps the scoped actual and %s issue on the selected Yearly point",
    (issue, amount, plotted, label) => {
      const option = historyBatch.scopeOptions.expenses[1];
      const report = {
        ...olderBook,
        periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
        flowValuation: {
          expenses: {
            total: "partial" as const,
            ...(issue && { [option.value]: issue }),
          },
        },
        historyScopeTotals: {
          ...olderBook.historyScopeTotals,
          expenses: { [option.value]: amount },
        },
      };
      const months = historyBatch.points.slice(0, 2);
      const monthly = historySummary(report, months, "expenses", option);
      if (!("total" in monthly)) throw new Error("Expected a flow");
      expect(monthly.total).toBe(amount);
      expect(monthly.issue).toBe(issue);
      const actuals = reportHistoryOptions(
        { ...chartSettings, points: months, metric: "expenses", average: null },
        englishReportT,
      );
      expect(actuals.data?.map((row) => row.expenses)).toEqual([1500, 2800]);
      const yearly = yearlySummary(
        report,
        "expenses",
        monthly.total,
        months[1],
        [],
        "en-US",
        monthly.issue,
      );
      const chart = reportHistoryOptions(
        {
          ...chartSettings,
          points: yearly.points,
          yearly: true,
          metric: "expenses",
          average: null,
        },
        englishReportT,
      );
      const datum = chart.data?.[0];
      expect(datum.expenses).toBe(plotted);
      const series = chart.series![0];
      if (series.type !== "bar") throw new Error("Expected a bar");
      const render = series.tooltip!.renderer!;
      expect(render({ datum } as Parameters<typeof render>[0])).toMatchObject({
        data: [{ value: label }],
      });
    },
  );

  it("leaves a gap for an unavailable monthly balance but plots the measured zero", () => {
    const points = historyBatch.points.slice(0, 2).map((point, i) => ({
      ...point,
      netWorth: 0,
      valuation: i === 0 ? { netWorth: "unavailable" as const } : undefined,
    }));
    const chart = reportHistoryOptions(
      { ...chartSettings, points, metric: "netWorth", average: null },
      englishReportT,
    );
    expect(chart.data?.map((point) => point.netWorth)).toEqual([null, 0]);
    expect(
      historySummary(olderBook, points.slice(0, 1), "netWorth").issue,
    ).toBe("unavailable");
  });

  const years = ["2024", "2025"].map((periodValue) => ({
    ...historyBatch.points[0],
    periodValue,
    periodLabel: periodValue,
    periodEndDate: `${periodValue}-12-31`,
  }));

  it.each(["year", "month"])("highlights the selected %s", (unit) => {
    const yearly = unit === "year";
    const points = yearly ? years : historyBatch.points.slice(0, 2);
    const settings = {
      ...chartSettings,
      yearly,
      singleMonth: !yearly,
      points,
    };
    const bars = reportHistoryOptions(
      { ...settings, average: 5, metric: "expenses" },
      englishReportT,
    );
    expect(bars.axes?.y?.crossLines).toContainEqual(
      expect.objectContaining({ ...dotted, value: 5 }),
    );
    expect(bars.data?.map((p) => (yearly ? p.year : p.month))).toEqual(
      yearly ? ["2024", "2025"] : ["Jan", "Feb"],
    );
    type Style = (p: { datum: unknown }) => {
      fillOpacity?: number;
      size?: number;
    };
    const bar = bars.series![0] as unknown as { itemStyler: Style };
    expect(bar.itemStyler({ datum: points[0] }).fillOpacity).toBe(0.45);
    expect(bar.itemStyler({ datum: points[1] }).fillOpacity).toBeUndefined();
    const area = reportHistoryOptions(
      { ...settings, average: null, metric: "assets" },
      englishReportT,
    );
    expect(area.axes?.y?.crossLines).toHaveLength(1);
    const { marker } = area.series![0] as unknown as {
      marker: { itemStyler: Style };
    };
    expect(marker.itemStyler({ datum: points[1] }).size).toBe(10);
    expect(marker.itemStyler({ datum: points[0] }).size).toBeUndefined();
  });

  it("includes the end month in rolling comparison labels", () => {
    const rolling = reportHistoryOptions(
      {
        ...chartSettings,
        yearly: true,
        points: years.map((p) => ({
          ...p,
          periodValue: `12m-${p.periodValue}-12`,
        })),
        average: null,
        metric: "netWorth",
      },
      englishReportT,
    );
    expect(rolling.data?.map((p) => p.year)).toEqual(["Dec 2024", "Dec 2025"]);
  });
  it.each([
    {
      average: 225,
      bounds: { preferredMax: 225 },
      lines: [baseline, { ...dotted, value: 225 }],
    },
    {
      average: -12.5,
      bounds: { preferredMin: -12.5 },
      lines: [baseline, { ...dotted, value: -12.5 }],
    },
    { average: 0, bounds: {}, lines: [{ ...dotted, value: 0 }] },
    { average: null, bounds: {}, lines: [baseline] },
  ])(
    "uses the summary average $average for the reference line",
    ({ average, bounds, lines }) => {
      const seriesLabel = "Expenses / Food / Groceries";
      const options = reportHistoryOptions(
        {
          ...chartSettings,
          points: [],
          metric: "expenses",
          seriesLabel,
          average,
        },
        englishReportT,
      );
      expect(options.axes?.y).toMatchObject({ ...bounds, crossLines: lines });
      expect(options.series).toMatchObject([{ yName: seriesLabel }]);
    },
  );

  it.each(historyMetricOptions(englishReportT))(
    "shows one series for $label",
    ({ value: metric, label }) => {
      const point = {
        periodValue: "2025-05",
        periodLabel: "May 2025",
        periodEndDate: "2025-05-31T00:00:00.000Z",
        totalReturn: 320,
        savings: 300,
        cashFlow: 260,
        income: 900,
        expenses: 600,
        gainsLosses: 20,
        assets: 1300,
        liabilities: 200,
        netWorth: 1100,
      };
      const balance = ["assets", "liabilities", "netWorth"].includes(metric);
      const options = reportHistoryOptions(
        {
          ...chartSettings,
          metric,
          average: balance ? null : point[metric],
          points: [point],
        },
        englishReportT,
      );
      expect(options.axes?.y?.crossLines).toHaveLength(balance ? 1 : 2);
      expect(options.data).toMatchObject([{ ...point, month: "May" }]);
      expect(options.series).toMatchObject([
        {
          type: balance ? "area" : "bar",
          xKey: "month",
          yKey: metric,
          yName: label,
          ...(balance ? { marker: { enabled: true } } : {}),
        },
      ]);
      expect(options.navigator).toBeUndefined();
      expect(options.ranges).toBeUndefined();
    },
  );
});
