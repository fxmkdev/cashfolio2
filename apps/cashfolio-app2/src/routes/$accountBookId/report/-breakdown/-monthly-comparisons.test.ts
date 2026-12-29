import { describe, expect, test, vi } from "vitest";
import { baseOverview } from "../-page-view.story-fixtures";
import {
  commonArgs,
  getBarSeries,
  renderChartOptions,
} from "./-breakdown-chart-test-helpers";
import { usePeriodBreakdownViewModel } from "./-period-breakdown-view-model";
import {
  isCompleteReportMonth,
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
        currencyFormatter,
        averages,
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

describe("monthly average chart markers", () => {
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
  expect(isCompleteReportMonth(full)).toBe(true);
  expect(isCompleteReportMonth({ ...full, selectedGranularity: "year" })).toBe(
    false,
  );
  expect(
    isCompleteReportMonth({ ...full, selectedGranularity: "rolling" }),
  ).toBe(false);
  expect(
    isCompleteReportMonth({
      ...full,
      minBookingDate: "2024-02-02T00:00:00.000Z",
    }),
  ).toBe(false);
  expect(isCompleteReportMonth({ ...full, maxDate: periodDateRange.to })).toBe(
    false,
  );
  expect(
    isCompleteReportMonth({
      ...full,
      periodDateRange: { ...periodDateRange, to: "2024-02-28T00:00:00.000Z" },
    }),
  ).toBe(false);
});
