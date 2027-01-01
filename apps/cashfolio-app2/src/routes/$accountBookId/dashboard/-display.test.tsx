import { comparisonTree } from "./-breakdown/-breakdown-table-rows";
import { MantineProvider } from "@mantine/core";
import { expect, test, vi } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import type { DisplayUnit } from "@/shared/reporting/period-display";
import {
  DisplayContext,
  useReportDisplay,
  type ReportDisplay,
  displayColumn,
} from "./-display";
import { annualFixture } from "./-history/annual-history.test-support";
import { renderReport } from "./-render-test-helpers";
import { buildReportPageStats } from "./-report-page-stats";
import {
  commonArgs,
  getBarSeries,
} from "./-breakdown/-breakdown-chart-test-helpers";
import { usePeriodBreakdownViewModel } from "./-breakdown/-period-breakdown-view-model";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});
function displayFor(
  unit?: DisplayUnit,
  count = 5,
  language: "en" | "de" | "es" = "en",
) {
  let result: ReportDisplay | undefined;
  function Harness() {
    const { overview } = annualFixture(count);
    result = useReportDisplay(overview, unit, currencyFormatter);
    return null;
  }
  renderReport(<Harness />, language);
  if (!result) throw new Error("Missing fixed-span display");
  return result;
}

test.each([
  [
    "de",
    "Jahresdurchschnitt · 5 Jahre",
    "in 5 Jahren",
    "Unvollständige Daten",
    "Bewertung nicht verfügbar",
  ],
  [
    "es",
    "Promedio anual · 5 años",
    "en 5 años",
    "Datos parciales",
    "Valoración no disponible",
  ],
] as const)(
  "localizes %s chart units and signed total warnings independently of the number locale",
  (language, caption, over, warning, missing) => {
    const display = displayFor("annualAverage", 5, language);
    expect(display.caption).toBe(caption + " · 2021–2025");
    expect(display.tooltip(display.amount(-60, "partial"))).toBe(
      "-€12.00 ⚠ · -€60.00 " + over + " · " + warning,
    );
    expect(display.tooltip(display.amount(0, "unavailable"))).toBe(
      "— · " + missing,
    );
  },
);

test.each([
  ["en", "Monthly Average", "2 months", "over 2 months"],
  ["de", "Monatsdurchschnitt", "2 Monate", "in 2 Monaten"],
  ["es", "Promedio mensual", "2 meses", "en 2 meses"],
] as const)(
  "labels actual dates, units, warnings and details in %s with US formatting",
  (language, label, duration, over) => {
    function Harness() {
      const { overview } = annualFixture();
      const report = {
        ...overview,
        multiYear: undefined,
        selectedGranularity: "rolling" as const,
        periodDateRange: { from: "2024-01-01", to: "2024-02-29" },
      };
      const display = useReportDisplay(report, undefined, currencyFormatter)!;
      expect(display.unit).toBe("monthlyAverage");
      expect(useReportDisplay(report, "total", currencyFormatter)?.unit).toBe(
        "total",
      );
      expect(
        useReportDisplay(
          { ...report, minBookingDate: "2024-01-02" },
          undefined,
          currencyFormatter,
        )?.unit,
      ).toBe("total");
      expect(display.caption).toBe(
        [label, duration, display.range].join(" · "),
      );
      expect(display.range).toMatch(/Jan 1.*Feb 29, 2024/);
      expect(display.closing).toBe("Feb 29, 2024");
      expect(display.tooltip(display.flow("expenses"))).toBe(
        "€600.00 · €1,200.00 " + over,
      );
      expect(
        displayColumn(display, () => display.flow("expenses")).headerName,
      ).toBe(display.caption);
      return null;
    }
    renderReport(<Harness />, language);
  },
);

test("uses one divisor after drilling and retains original bar ranking and percentages", () => {
  const display = displayFor("monthlyAverage");
  function Bars() {
    const { chartOptions } = usePeriodBreakdownViewModel({
      ...commonArgs,
      overview: display.overview,
      currencyFormatter,
      selectedBreakdown: "expense",
      selectedChartType: "bar",
      drillPathByBreakdown: { expense: ["group:food"], income: [] },
      setDrillPathByBreakdown: vi.fn(),
    });
    const [food, dining] = getBarSeries(chartOptions);
    expect(food.data?.[0]).toMatchObject({
      label: "Groceries",
      amount: 15,
      originalAmount: 900,
      amountTitle: "Monthly Average · 60 months · 2021–2025",
      amountLabel: "€15.00 · €900.00 over 60 months",
    });
    expect(food.data?.[0].percentage).toBeCloseTo(64.2857);
    expect(dining.data?.[0].amount).toBeCloseTo(500 / 60, 8);
    expect(dining.data?.[0].amountLabel).toContain("€8.33");
    expect(food.errorBar).toBeUndefined();
    return null;
  }
  renderReport(
    <DisplayContext value={display}>
      <Bars />
    </DisplayContext>,
  );
});

test("sub-cent monthly bars retain shares and two independent drill targets", () => {
  const display = displayFor("monthlyAverage", 10);
  const open = vi.fn();
  function Bars() {
    const overview = {
      ...display.overview,
      expenseBreakdown: {
        ...display.overview.expenseBreakdown,
        hierarchy: ["a", "b"].map((label) => ({
          label,
          id: "account:" + label,
          kind: "account" as const,
          amount: 0.3,
          children: [],
        })),
      },
    };
    const { chartOptions } = usePeriodBreakdownViewModel({
      ...commonArgs,
      overview,
      currencyFormatter,
      selectedBreakdown: "expense",
      selectedChartType: "bar",
      drillPathByBreakdown: { expense: [], income: [] },
      setDrillPathByBreakdown: vi.fn(),
      onBreakdownAccountDoubleClick: open,
    });
    const series = getBarSeries(chartOptions);
    expect(series).toHaveLength(2);
    for (const bar of series) {
      const datum = bar.data?.[0];
      expect(datum).toMatchObject({
        amount: 0.0025,
        percentage: 50,
        amountLabel: "€0.00 · €0.30 over 120 months",
      });
      const drill = bar.listeners?.seriesNodeDoubleClick;
      if (!drill) throw new Error("Missing drill action");
      drill({ datum, event: new Event("dblclick") } as Parameters<
        typeof drill
      >[0]);
    }
    return null;
  }
  renderReport(
    <DisplayContext value={display}>
      <Bars />
    </DisplayContext>,
  );
  expect(open.mock.calls).toEqual([["a"], ["b"]]);
});

test("presents uncovered, partial and zero totals separately", () => {
  const display = displayFor("total");
  expect(display.detail(display.amount(0, "unavailable"))).toBe(
    "Valuation unavailable",
  );
  expect(display.detail(display.amount(0, "partial"))).toBe(
    "€0.00 over 5 years · Partial Data",
  );
  expect(display.detail(display.amount(0))).toBe("€0.00 over 5 years");
});

test("renders a signed, partially valued cell with the original total and accessible warning", () => {
  const display = displayFor();
  const column = displayColumn<number>(
    display,
    (total) => display.amount(total, "partial"),
    "Movement",
  );
  expect(column.headerName).toBe(
    "Movement · Annual Average · 5 years · 2021–2025",
  );
  const Cell = column.cellRenderer;
  const markup = renderReport(
    <MantineProvider>
      <Cell data={-1200} />
    </MantineProvider>,
  );
  expect(markup).toContain("-€240.00 ⚠");
  expect(markup).toContain("-€1,200.00 over 5 years · Partial Data");
  expect(display.tooltip(display.amount(0, "unavailable"))).toBe(
    "— · Valuation unavailable",
  );
  expect(display.format(display.amount(0))).toBe("€0");
  expect(display.format(display.amount(7.49))).toBe("€1");
  expect(display.format(display.amount(-0.01))).toBe("-<€1");
});

test("restores only eligible choices and keeps the closing date and rate independent of the unit", () => {
  expect(displayFor("annualAverage", 1).unit).toBe("total");
  expect(displayFor("monthlyAverage", 1).divisor).toBe(12);
  for (const unit of ["total", "annualAverage", "monthlyAverage"] as const) {
    const display = displayFor(unit);
    const { statCards, endOfPeriodStatCards } = buildReportPageStats(
      {
        display,
        overview: display.overview,
        currencyFormatter,
        savingsRateFormatter: new Intl.NumberFormat("en-US", {
          style: "percent",
          maximumFractionDigits: 2,
        }),
      },
      englishReportT,
    );
    expect(
      statCards.find((card) => card.id === "savings")?.secondaryValue,
    ).toBe("31.25%");
    expect(statCards.find((card) => card.id === "expenses")?.value).toBe(
      unit === "total" ? "€1,200" : unit === "annualAverage" ? "€240" : "€20",
    );
    expect(display.closing).toBe("Dec 31, 2025");
    expect(endOfPeriodStatCards[0].value).toBe("€245K");
  }
});

test("uses the comparison grid's rounding for half-cent chart averages", () => {
  const display = displayFor("monthlyAverage", 3);
  const values = {
    total: 53.46,
    skipped: 0,
    rows: [
      {
        id: "account:travel",
        name: "Travel",
        kind: "account" as const,
        parentId: undefined,
        average: 53.46,
      },
    ],
  };
  function Bars() {
    const { chartOptions } = usePeriodBreakdownViewModel({
      ...commonArgs,
      overview: display.overview,
      currencyFormatter,
      selectedBreakdown: "expense",
      selectedChartType: "bar",
      drillPathByBreakdown: { expense: [], income: [] },
      setDrillPathByBreakdown: vi.fn(),
      tree: comparisonTree({ hierarchy: [] }, values, (_, name) => name),
      comparison: { values, label: "Previous Period", caption: "" },
    });
    expect(getBarSeries(chartOptions)[0].data?.[0]).toMatchObject({
      baseline: 1.485,
      baselineLabel: "€1.49 · €53.46 over 36 months",
      changeLabel: "-€1.49 (-100%) · -€53.46 over 36 months",
    });
    return null;
  }
  renderReport(
    <DisplayContext value={display}>
      <Bars />
    </DisplayContext>,
  );
});
