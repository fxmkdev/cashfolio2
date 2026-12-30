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
function displayFor(unit?: DisplayUnit, count = 5) {
  let result: ReportDisplay | undefined;
  function Harness() {
    const { overview } = annualFixture(count);
    result = useReportDisplay(overview, unit, currencyFormatter);
    return null;
  }
  renderReport(<Harness />);
  if (!result) throw new Error("Missing fixed-span display");
  return result;
}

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
    expect(dining.data?.[0].amount).toBe(8.33);
    expect(food.errorBar).toBeUndefined();
    return null;
  }
  renderReport(
    <DisplayContext value={display}>
      <Bars />
    </DisplayContext>,
  );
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
  expect(display.format(display.amount(0))).toBe("€0.00");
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
      unit === "total"
        ? "€1,200.00"
        : unit === "annualAverage"
          ? "€240.00"
          : "€20.00",
    );
    expect(display.closing).toBe("Dec 31, 2025");
    expect(endOfPeriodStatCards[0].value).toBe("€245,000.00");
  }
});
