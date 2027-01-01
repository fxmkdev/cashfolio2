import { historyLineModel } from "./line-series";
import { yearlySummary } from "./yearly-history";
import { historySummary } from "./summary";
import { historyBatch, monthlyActuals, olderBook } from "./card.story-fixtures";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { DEFAULT_THEME } from "@mantine/core";
import { describe, expect, it } from "vitest";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { historyMetricOptions } from "@/shared/reporting/history-metric";
import { reportHistoryOptions } from "./monthly-history";
import { readContextPage } from "./context-page";
import { historyPointChoices } from "./point-navigation";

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
  it.each(["expenses", "netWorth"] as const)(
    "keeps coverage, partial prices and zeroes on older %s tooltips",
    async (metric) => {
      const overview = {
        ...olderBook,
        selectedGranularity: "month" as const,
        periodDateRange: { from: "2025-06-01", to: "2025-06-30" },
        minBookingDate: "2019-03-14",
      };
      const points = await readContextPage(
        {
          accountBookId: "book",
          overview,
          locale: "en-US",
          base: historyBatch,
          view: { metric, scope: "total" },
          loadHistory: async ({ data }) => {
            const batch = monthlyActuals(data);
            return {
              ...batch,
              points: batch.points.map((point, index) => ({
                ...point,
                [metric]: index === 0 ? 125 : 0,
                valuation:
                  index === 0
                    ? {
                        expenses: "partial" as const,
                        netWorth: "partial" as const,
                      }
                    : { income: "partial" as const },
              })),
            };
          },
        },
        60,
        76,
        new AbortController().signal,
      );
      if (!points) throw new Error("Expected the opening page");
      const choices = historyPointChoices(points, overview, metric, "en-US");
      expect(choices[0].label).toMatch(/Mar 14.*31, 2019/);
      const chart = reportHistoryOptions(
        {
          ...chartSettings,
          overview,
          points,
          singleMonth: true,
          metric,
        },
        englishReportT,
      );
      const series = chart.series![0];
      if (series.type !== "bar" && series.type !== "area")
        throw new Error("Expected a bar or balance");
      const render = series.tooltip!.renderer!;
      const hover = (index: number) =>
        render({ datum: chart.data![index] } as Parameters<typeof render>[0]);
      expect(hover(0)).toMatchObject({
        heading: metric === "expenses" ? choices[0].label : "Mar 31, 2019",
        data: [{ value: "$125.00 · Partial Data" }],
        ...(metric === "netWorth" && {
          symbol: {
            line: { stroke: chartSettings.colors.positiveMarkerColor },
          },
        }),
      });
      expect(hover(1)).toMatchObject({ data: [{ value: "$0.00" }] });
    },
  );
  it("groups a partial month's actual and cumulative values under one covered range", () => {
    const { points } = historyBatch;
    const lines = historyLineModel(
      olderBook,
      "expenses",
      points,
      [],
      { cumulative: true, rolling: false },
      chartSettings.currencyFormatter,
      englishReportT,
    );
    const chart = reportHistoryOptions(
      {
        ...chartSettings,
        overview: olderBook,
        metric: "expenses",
        points,
        lines,
      },
      englishReportT,
    );
    const datum = chart.data!.at(-1);
    const headings = chart.series!.map((series) => {
      const render = series.tooltip?.renderer as (args: { datum: unknown }) => {
        heading: string;
      };
      return render({ datum }).heading;
    });
    expect(headings).toHaveLength(2);
    expect(headings[0]).toMatch(/Mar 1.*27, 2026/);
    expect(headings[1]).toBe(headings[0]);
    expect(lines.description).toContain(headings[0]);
  });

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
      if (monthly.total === undefined) throw new Error("Expected a flow");
      expect(monthly.total).toBe(amount);
      expect(monthly.issue).toBe(issue);
      const actuals = reportHistoryOptions(
        { ...chartSettings, points: months, metric: "expenses" },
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
      { ...chartSettings, points, metric: "netWorth" },
      englishReportT,
    );
    expect(chart.data?.map((point) => point.netWorth)).toEqual([null, 0]);
    expect(
      historySummary(olderBook, points.slice(0, 1), "netWorth").issue,
    ).toBe("unavailable");
  });

  it("distinguishes repeated months in longer single-month charts", () => {
    const { points } = monthlyActuals({
      accountBookId: "book",
      locale: "en-US",
      granularity: "month",
      pageSize: 36,
      before: "2025-07",
    });
    const options = reportHistoryOptions(
      {
        ...chartSettings,
        points,
        metric: "expenses",
        singleMonth: true,
      },
      englishReportT,
    );
    expect(new Set(options.data?.map((p) => p.month)).size).toBe(36);
    expect(options.data?.at(-1)?.month).toContain("2025");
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
      { ...settings, metric: "expenses" },
      englishReportT,
    );
    expect(bars.axes?.y?.crossLines).toContainEqual(
      expect.objectContaining(baseline),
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
      { ...settings, metric: "assets" },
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

        metric: "netWorth",
      },
      englishReportT,
    );
    expect(rolling.data?.map((p) => p.year)).toEqual(["Dec 2024", "Dec 2025"]);
  });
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

          points: [point],
        },
        englishReportT,
      );
      expect(options.axes?.y?.crossLines).toMatchObject([baseline]);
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
