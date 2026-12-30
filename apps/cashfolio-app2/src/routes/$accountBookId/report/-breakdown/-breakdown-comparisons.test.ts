import { describe, expect, test, vi } from "vitest";
import { baseOverview } from "../-page-view.story-fixtures";
import {
  commonArgs,
  getBarSeries,
  renderChartOptions,
} from "./-breakdown-chart-test-helpers";
import { usePeriodBreakdownViewModel } from "./-period-breakdown-view-model";
import {
  canCompareBreakdownBars,
  type CategoryAverages,
} from "./-use-breakdown-averages";
import type { BreakdownType } from "./-breakdown-types";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
function bars(
  selectedBreakdown: BreakdownType,
  id: string,
  average: number | null,
  path: string[] = [],
  selectedGranularity: typeof baseOverview.selectedGranularity = "month",
) {
  const averages: CategoryAverages = {
    total: average,
    skipped: average == null ? 1 : 0,
    rows: [
      {
        id,
        average,
        name: "Same name",
        kind: id.startsWith("group:") ? "group" : "account",
        parentId: path.at(-1),
      },
    ],
  };
  const options = renderChartOptions(
    () =>
      usePeriodBreakdownViewModel({
        ...commonArgs,
        overview: { ...baseOverview, selectedGranularity },
        currencyFormatter,
        averages: { count: 3, ranges: [], income: averages, expense: averages },
        selectedBreakdown,
        selectedChartType: "bar",
        drillPathByBreakdown: {
          expense: [],
          income: [],
          cashFlow: [],
          [selectedBreakdown]: path,
        },
        setDrillPathByBreakdown: vi.fn(),
      }).chartOptions,
  );
  return getBarSeries(options);
}
function tooltip(series: ReturnType<typeof getBarSeries>[number]) {
  const renderer = series.tooltip!.renderer!;
  return renderer({ datum: series.data![0] } as Parameters<typeof renderer>[0]);
}

describe("breakdown average chart markers", () => {
  test("does not treat a span shortened to one year as 12 Months", () => {
    expect(
      canCompareBreakdownBars({
        selectedGranularity: "multi-year",
        periodDateRange: { from: "2025-01-01", to: "2025-12-31" },
        minBookingDate: "2024-07-01",
        maxDate: "2026-07-01",
      }),
    ).toBe(false);
  });

  test.each(["year", "rolling"] as const)(
    "labels %s bars with the yearly average",
    (granularity) => {
      const [housing] = bars("expense", "group:housing", 2000, [], granularity);
      expect(housing.errorBar).toBeDefined();
      expect(tooltip(housing)).toMatchObject({
        data: expect.arrayContaining([
          { label: "Average (3 Years)", value: "$2,000.00" },
          { label: "Difference from Average", value: "-$100.00 (-5%)" },
        ]),
      });
    },
  );
  test("preserves selected bars and shares with a group average beyond every bar", () => {
    const [housing, food] = bars("expense", "group:housing", 2500);
    expect(housing).toMatchObject({
      type: "bar",
      direction: "horizontal",
      yKey: "amount",
      data: [{ amount: 1900, average: 2500 }],
      errorBar: {
        yLowerKey: "average",
        yUpperKey: "average",
        cap: { length: 20, strokeWidth: 3 },
      },
    });
    expect(tooltip(housing)).toEqual({
      heading: "Housing",
      data: [
        { label: "Amount", value: "$1,900.00" },
        { label: "Share", value: housing.data![0].percentageLabel },
        { label: "Monthly Average", value: "$2,500.00" },
        { label: "Difference from Average", value: "-$600.00 (-24%)" },
      ],
    });
    expect(food.errorBar).toBeUndefined();
  });
  test("uses account IDs and signed changes when drilling into income", () => {
    const [dividends, interest] = bars(
      "income",
      "account:account-interest",
      300,
      ["group:investments"],
    );
    expect(dividends.errorBar).toBeUndefined();
    expect(tooltip(interest)).toMatchObject({
      heading: "Interest",
      data: expect.arrayContaining([
        { label: "Monthly Average", value: "$300.00" },
        { label: "Difference from Average", value: "+$100.00 (+33.3%)" },
      ]),
    });
  });
  test.each([
    [0, "+$1,600.00"],
    [-10, "+$1,610.00"],
  ] as const)("omits a percentage for a %s baseline", (average, change) => {
    const [rent] = bars("expense", "account:account-rent", average, [
      "group:housing",
    ]);
    expect(rent.errorBar).toBeDefined();
    expect(tooltip(rent)).toMatchObject({
      data: expect.arrayContaining([
        { label: "Difference from Average", value: change },
      ]),
    });
  });
  test("distinguishes a new category from one without usable rates in prior years", () => {
    const [housing, food] = bars("expense", "group:housing", null, [], "year");
    expect(housing.errorBar).toBeUndefined();
    expect(food.data![0].average).toBe(0);
    expect(tooltip(food)).toMatchObject({
      data: expect.arrayContaining([
        { label: "Average (3 Years)", value: "$0.00" },
      ]),
    });
  });
  test("keeps Cash Flow and unvalued categories free of comparisons", () => {
    const [salary] = bars("income", "group:salary", null);
    const cash = bars("cashFlow", "account:account-main-cash", 250);
    for (const bar of [salary, ...cash]) {
      expect(bar.errorBar).toBeUndefined();
      expect(tooltip(bar)).toMatchObject({
        data: [expect.anything(), expect.anything()],
      });
    }
  });
});

test.each([
  ["year", "2024-01-01", "2024-12-31", true],
  ["year", "2024-01-01", "2024-11-30", true],
  ["year", "2024-03-01", "2024-12-31", false],
  ["rolling", "2023-03-01", "2024-02-29", true],
  ["rolling", "2023-03-02", "2024-02-29", false],
  ["rolling", "2023-04-01", "2024-02-29", false],
] as const)(
  "%s from %s through %s has comparable bars: %s",
  (selectedGranularity, from, to, comparable) => {
    expect(
      canCompareBreakdownBars({
        ...baseOverview,
        selectedGranularity,
        periodDateRange: {
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
        },
      }),
    ).toBe(comparable);
  },
);

test.each([
  ["year", "2026-01-01", "2026-01-01", true],
  ["year", "2026-01-01", "2026-01-02", false],
  ["rolling", "2025-03-01", "2026-02-28", false],
] as const)(
  "when the %s cutoff is today, only a one-day January 1 YTD report is comparable (%s to %s)",
  (selectedGranularity, from, to, comparable) => {
    const maxDate = new Date(to).toISOString();
    expect(
      canCompareBreakdownBars({
        ...baseOverview,
        selectedGranularity,
        periodDateRange: { from: new Date(from).toISOString(), to: maxDate },
        maxDate,
      }),
    ).toBe(comparable);
  },
);

test("only a full, closed UTC month since book opening is comparable", () => {
  const periodDateRange = {
    from: "2024-02-01T00:00:00.000Z",
    to: "2024-02-29T00:00:00.000Z",
  };
  const full = {
    ...baseOverview,
    periodDateRange,
    minBookingDate: periodDateRange.from,
    maxDate: "2024-03-01T00:00:00.000Z",
  };
  expect(canCompareBreakdownBars(full)).toBe(true);
  expect(
    canCompareBreakdownBars({ ...full, selectedGranularity: "year" }),
  ).toBe(false);
  expect(
    canCompareBreakdownBars({ ...full, selectedGranularity: "rolling" }),
  ).toBe(false);
  expect(
    canCompareBreakdownBars({
      ...full,
      minBookingDate: "2024-02-02T00:00:00.000Z",
    }),
  ).toBe(false);
  expect(
    canCompareBreakdownBars({ ...full, maxDate: periodDateRange.to }),
  ).toBe(false);
  expect(
    canCompareBreakdownBars({
      ...full,
      periodDateRange: { ...periodDateRange, to: "2024-02-28T00:00:00.000Z" },
    }),
  ).toBe(false);
});
