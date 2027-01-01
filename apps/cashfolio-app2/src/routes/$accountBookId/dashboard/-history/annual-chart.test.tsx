import { DEFAULT_THEME, MantineProvider } from "@mantine/core";
import { expect, it, vi } from "vitest";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { buildPeriodDisplay } from "@/shared/reporting/period-display";
import { renderReport } from "../-render-test-helpers";
import { annualFixture } from "./annual-history.test-support";
import { AnnualChart, annualChartModel } from "./annual-chart";

vi.mock("@/components/charts/localized-chart", () => ({
  LocalizedChart: () => null,
}));
function settings(count = 5) {
  const { overview, batch } = annualFixture(
    count,
    count === 3 || count === 10 ? count : 5,
  );
  return {
    overview,
    points: batch.points,
    metric: "expenses" as const,
    scope: "total" as const,
    seriesLabel: "Expenses",
    locale: "en-US" as const,
    currencyFormatter: new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "EUR",
    }),
    colors: getDashboardChartThemeColors({
      theme: DEFAULT_THEME,
      isDarkMode: false,
    }),
  };
}
it.each([3, 5, 10, 2])(
  "preserves actuals, scale and annual average across display choices over %i years",
  (count) => {
    const props = settings(count);
    for (const unit of ["total", "monthlyAverage", "annualAverage"] as const) {
      const { overview } = buildPeriodDisplay(props.overview, unit);
      const { line, options } = annualChartModel(
        { ...props, overview },
        englishReportT,
      );
      expect(options.data?.map((point) => point.expenses)).toEqual([
        ...Array(count - 1).fill(0),
        1200,
      ]);
      expect(options.axes?.y).toMatchObject({
        preferredMax: 1200 / count,
        crossLines: expect.arrayContaining([
          expect.objectContaining({ value: 1200 / count, lineDash: "dot" }),
        ]),
      });
      expect(line?.label).toBe(
        `Annual Average (${2026 - count}–2025 · ${count} Years)`,
      );
      expect(line?.value).toBe(props.currencyFormatter.format(1200 / count));
    }
  },
);

it("takes the signed scope total from the overview even when annual amounts round differently", () => {
  const props = settings();
  props.overview.historyScopeTotals!.expenses["account:groceries"] = -51;
  props.points[4].expenses = -51.04;
  const { line, primary, options } = annualChartModel(
    {
      ...props,
      scope: "account:groceries",
      seriesLabel: "Expenses / Groceries",
    },
    englishReportT,
  );
  expect(primary.value).toBe("-€51.00");
  expect(line?.value).toBe("-€10.20");
  expect(options.axes?.y?.crossLines).toContainEqual(
    expect.objectContaining({ value: -10.2 }),
  );
  const renderer = options.series![0].tooltip!.renderer as (
    p: unknown,
  ) => unknown;
  expect(renderer({ datum: options.data![4] })).toEqual({
    heading: "2025",
    data: [{ label: "Expenses / Groceries", value: "-€51.04" }, line],
  });
});

it("retains a zero line but omits single-year and unavailable averages", () => {
  const props = settings();
  props.overview.stats.expenses = 0;
  const zero = annualChartModel(props, englishReportT);
  expect(zero.options.axes?.y?.crossLines).toMatchObject([
    { lineDash: "dot", value: 0 },
  ]);
  expect(annualChartModel(settings(1), englishReportT).line).toBeUndefined();
  props.overview.flowValuation = { expenses: { total: "unavailable" } };
  const unavailable = annualChartModel(props, englishReportT);
  expect(unavailable.primary.value).toBe("—");
  expect(unavailable.line).toBeUndefined();
});

it.each([-80, 0, 80])(
  "matches the annual Net Worth tooltip symbol to the marker for %i",
  (netWorth) => {
    const props = {
      ...settings(),
      metric: "netWorth" as const,
      seriesLabel: "Net Worth",
    };
    props.points[4].netWorth = netWorth;
    props.points[4].valuation = { netWorth: "partial" };
    const { options } = annualChartModel(props, englishReportT);
    const renderer = options.series![0].tooltip!.renderer as (
      p: unknown,
    ) => unknown;
    const stroke =
      netWorth < 0
        ? props.colors.negativeMarkerColor
        : props.colors.positiveMarkerColor;
    expect(renderer({ datum: options.data![4] })).toMatchObject({
      symbol: { line: { stroke } },
      heading: "Dec 31, 2025",
      data: [
        {
          label: "Net Worth",
          value: `${props.currencyFormatter.format(netWorth)} · Partial Data`,
        },
      ],
    });
  },
);

it("renders the latest scoped balance without a line and gaps only missing years", () => {
  const props = {
    ...settings(),
    metric: "netWorth" as const,
    scope: "account:bank" as const,
  };
  props.points[1].valuation = { netWorth: "unavailable" };
  props.points[4].netWorth = -80;
  const chart = annualChartModel(props, englishReportT);
  expect(chart.primary).toEqual({
    label: "Closing Balance (Dec 31, 2025)",
    value: "-€80.00",
  });
  expect(chart.line).toBeUndefined();
  expect(chart.options.series?.[0].type).toBe("area");
  expect(chart.options.data?.[1].netWorth).toBeNull();
  props.points[4].valuation = { netWorth: "unavailable" };
  expect(annualChartModel(props, englishReportT).primary.value).toBe("—");
});

it("labels partial and missing years accessibly and keeps the full divisor", () => {
  const props = settings();
  props.overview.flowValuation = { expenses: { total: "partial" } };
  props.points[0].valuation = { income: "unavailable" };
  props.points[1].valuation = { expenses: "unavailable" };
  props.points[4].valuation = { expenses: "partial" };
  const chart = annualChartModel(props, englishReportT);
  expect(chart.options.data?.map((p) => p.expenses)).toEqual([
    0,
    null,
    0,
    0,
    1200,
  ]);
  expect(chart.line?.value).toBe("€240.00 · Partial Data");
  const element = (
    <MantineProvider>
      <AnnualChart {...props} />
    </MantineProvider>
  );
  const html = renderReport(element);
  expect(html).toContain('aria-label="Expenses (2021–2025)"');
  expect(html).toContain("Gaps indicate missing valuations for 2022.");
  expect(html).toContain("2025 · €1,200.00 · Partial Data");
  expect(renderReport(element, "de")).toContain(
    "Jahresdurchschnitt (2021–2025 · 5 Jahre)",
  );
  expect(renderReport(element, "es")).toContain(
    "Promedio anual (2021–2025 · 5 años)",
  );
});

it("labels both partial bars with actual dates and keeps conversion gaps without an annual line", () => {
  const props = settings(15);
  props.overview.periodDateRange = { from: "2012-07-15", to: "2026-07-14" };
  props.overview.multiYear = {
    lifetime: "all-time",
    pin: "all-time_2012-07-15_2026-07-14",
    partialYears: true,
    yearCount: 15,
    monthCount: 0,
  };
  props.points = props.points.map((p, i) => ({
    ...p,
    periodValue: String(2012 + i),
    periodStartDate: i ? `${2012 + i}-01-01` : "2012-07-15",
    periodEndDate: i === 14 ? "2026-07-14" : `${2012 + i}-12-31`,
  }));
  props.points[0].valuation = { expenses: "partial" };
  props.points[14].valuation = { expenses: "unavailable" };
  const { options, line, actuals } = annualChartModel(props, englishReportT);
  expect(line).toBeUndefined();
  expect(options.data).toHaveLength(15);
  expect(options.data?.[0].year).toMatch(/Jul 15.*Dec 31.*2012/);
  expect(options.data?.[14].year).toMatch(/Jan 1.*Jul 14.*2026/);
  expect(options.data?.[14].expenses).toBeNull();
  expect(actuals[0].heading).toBe(options.data?.[0].year);
  expect(actuals[0].status).toBe("partial");
});

it("shows the precise annual average in three-decimal currencies", () => {
  const props = settings(2);
  props.currencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "KWD",
  });
  props.overview.stats.expenses = 2.99;
  const { line } = annualChartModel(props, englishReportT);
  expect(line?.value).toBe(props.currencyFormatter.format(1.495));
});
