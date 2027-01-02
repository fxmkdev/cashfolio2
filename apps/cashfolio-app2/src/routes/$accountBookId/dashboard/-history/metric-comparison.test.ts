import { expect, it, vi } from "vitest";
import { DEFAULT_THEME } from "@mantine/core";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { englishReportT as t } from "@/shared/reporting/report-test-support";
import { historyBatch, overview } from "./card.story-fixtures";
import {
  combinePoints,
  validComparison,
  resolveMetric,
  presets,
  type ComparedMetric,
} from "./metric-comparison";
import { reportHistoryOptions } from "./monthly-history";
import { historyPointChoices } from "./point-navigation";
import { comparisonDisplay, comparisonOptions } from "./comparison-chart";
import { interactiveOptions } from "./interactive-options";
import { timelineOptions } from "./timeline-options";
import { historyCalendar } from "./chart-range";

const grocery: ComparedMetric = {
  metric: "expenses",
  scope: "account:groceries",
  available: true,
};
const dining: ComparedMetric = { ...grocery, scope: "account:dining" };
const income: ComparedMetric = {
  metric: "income",
  scope: "total",
  available: true,
};
const cash: ComparedMetric = {
  metric: "netWorth",
  scope: "account:cash",
  available: true,
};
const bank: ComparedMetric = { ...cash, scope: "account:bank" };

it("admits distinct scopes of one metric and compatible totals", () => {
  for (const pair of presets)
    expect(
      validComparison(pair.map((metric) => ({ metric, scope: "total" }))),
    ).toBe(true);
  expect(validComparison([grocery, dining, income])).toBe(true);
  expect(validComparison([cash, bank])).toBe(true);
  for (const invalid of [
    [cash],
    [cash, bank, grocery],
    [grocery, dining, { ...grocery }],
    [grocery, dining, income, { ...income, metric: "savings" as const }],
  ]) {
    expect(validComparison(invalid)).toBe(false);
  }
});

it("retains the last known name and distinguishes missing accounts from missing prices", () => {
  const item = resolveMetric(grocery, historyBatch.scopeOptions, true);
  expect(item.option?.label).toBe("Food / Groceries");
  const missing = resolveMetric(
    item,
    { ...historyBatch.scopeOptions, expenses: [] },
    true,
  );
  expect(missing).toMatchObject({ available: false, option: item.option });
  expect(resolveMetric(missing, historyBatch.scopeOptions, true)).toEqual(item);
  expect(
    resolveMetric(
      { metric: "cashFlow", scope: "total" },
      historyBatch.scopeOptions,
      false,
    ).available,
  ).toBe(false);
  expect(combinePoints([missing], [undefined])).toEqual([]);
});

const colors = getDashboardChartThemeColors({
  theme: DEFAULT_THEME,
  isDarkMode: false,
});
const currency = new Intl.NumberFormat("en-US");
const calendar = historyCalendar({ overview, base: historyBatch }, false);
const point = historyBatch.points[0];
it("rejects mismatched period coverage", () => {
  for (const p of [
    { ...point, periodEndDate: "2026-01-30" },
    { ...point, periodValue: "2025-01" },
    { ...point, periodStartDate: "2026-01-02" },
  ]) {
    expect(combinePoints([grocery, dining], [[point], [p]])).toBeNull();
  }
  expect(combinePoints([cash, bank], [[point], []])).toBeNull();
});

it("keeps a priced zero selectable when the other category has a valuation gap", () => {
  const metrics = [grocery, dining, { ...income, available: false }];
  const points = combinePoints(metrics, [
    [{ ...point, valuation: { expenses: "unavailable" } }],
    [{ ...point, expenses: 0 }],
    undefined,
  ])!;
  expect(
    historyPointChoices(points, overview, "expenses", "en-US"),
  ).toHaveLength(1);
  expect(
    historyPointChoices(
      combinePoints(
        [grocery],
        [[{ ...point, valuation: { expenses: "unavailable" } }]],
      )!,
      overview,
      "expenses",
      "en-US",
    ),
  ).toEqual([]);
  const model = comparisonDisplay(metrics, colors, currency, t);
  const base = reportHistoryOptions(
    {
      points,
      metric: "expenses",
      colors,
      currencyFormatter: currency,
      locale: "en-US",
    },
    t,
  );
  const options = comparisonOptions(base, model, false, overview, "en-US", t);
  expect(options.data![0]).toMatchObject({
    series0: null,
    series1: 0,
    series2: null,
  });
  expect(options.series?.map((s) => s.type)).toEqual(["bar", "bar"]);
  const bar = options.series![1];
  if (bar.type !== "bar") throw Error("Expected grouped columns");
  expect(bar.stacked).toBeFalsy();
  const render = bar.tooltip!.renderer!;
  expect(
    render({ datum: points[0] } as Parameters<typeof render>[0]),
  ).toMatchObject({
    data: [
      { value: "— · Valuation unavailable" },
      { value: "0" },
      { value: "Unavailable for this period" },
    ],
  });
});

it.each([1, 3])(
  "centers three columns under each tick for %i month(s)",
  (count) => {
    const metrics = [income, grocery, dining];
    const data = historyBatch.points.slice(0, count);
    const points = combinePoints(metrics, [data, data, data])!;
    const base = reportHistoryOptions(
      {
        points,
        metric: "income",
        colors,
        currencyFormatter: currency,
        locale: "en-US",
      },
      t,
    );
    const options = comparisonOptions(
      base,
      comparisonDisplay(metrics, colors, currency, t),
      false,
      overview,
      "en-US",
      t,
    );
    const view = timelineOptions(options, calendar, "red", "en-US", false);
    const step = count === 1 ? 31 : 29.5;
    for (const row of view.data!) {
      const center = (+row.startDate + +row.endExclusive) / 2;
      expect(+row.month + (step * 86400000) / 3).toBe(center);
    }
  },
);

it("positions every balance on the closing date and selects the period from either line", () => {
  const metrics = [bank, cash];
  const points = combinePoints(metrics, [
    [{ ...point, netWorth: -45 }],
    [{ ...point, netWorth: 100, valuation: { netWorth: "partial" } }],
  ])!;
  const model = comparisonDisplay(metrics, colors, currency, t);
  const base = reportHistoryOptions(
    {
      points,
      metric: "netWorth",
      colors,
      currencyFormatter: currency,
      locale: "en-US",
    },
    t,
  );
  const options = comparisonOptions(base, model, false, overview, "en-US", t);
  const timeline = timelineOptions(
    options,
    calendar,
    "red",
    "en-US",
    model.balance,
  );
  expect(timeline.data![0]).toMatchObject({
    month: new Date("2026-01-31"),
    series0: -45,
    series1: 100,
  });
  const select = vi.fn();
  const view = interactiveOptions(timeline, point.periodValue, "black", select);
  expect(view.series).toHaveLength(2);
  for (const line of view.series!) {
    if (line.type !== "line") throw Error("Expected lines");
    const click = line.listeners!.seriesNodeClick!;
    click({ datum: points[0] } as Parameters<typeof click>[0]);
    const render = line.tooltip!.renderer!;
    expect(
      render({ datum: points[0] } as Parameters<typeof render>[0]),
    ).toMatchObject({
      heading: "Jan 31, 2026",
      data: [{ value: "-45" }, { value: expect.stringContaining("100 · ") }],
    });
  }
  expect(select.mock.calls).toEqual([["2026-01"], ["2026-01"]]);
});
