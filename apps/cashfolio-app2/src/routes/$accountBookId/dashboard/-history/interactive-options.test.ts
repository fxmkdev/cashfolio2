import { categoryModel } from "./category-series";
import { DEFAULT_THEME } from "@mantine/core";
import { expect, test, vi } from "vitest";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { historyBatch } from "./card.story-fixtures";
import { interactiveOptions } from "./interactive-options";
import { reportHistoryOptions } from "./monthly-history";

const colors = getDashboardChartThemeColors({
  theme: DEFAULT_THEME,
  isDarkMode: true,
});
const points = [
  { ...historyBatch.points[0], netWorth: -100 },
  { ...historyBatch.points[1], expenses: 0 },
  historyBatch.points[2],
];

function chart(metric: "netWorth" | "expenses") {
  return reportHistoryOptions(
    {
      points,
      metric,
      colors,

      currencyFormatter: new Intl.NumberFormat("en-US"),
      locale: "en-US",
    },
    englishReportT,
  );
}

test("every segment selects its period and shares the category tooltip", () => {
  const children = historyBatch.scopeOptions.expenses.map((option, i) => ({
    option,
    amount: String(i + 1),
  }));
  const data = [{ ...points[0], expenses: 3, children }];
  const categories = {
    ...categoryModel(data),
    label: (option?: (typeof children)[number]["option"]) =>
      option?.label ?? "Other",
    colors: ["red", "blue"],
    drill: vi.fn(),
  };
  const select = vi.fn();
  const options = reportHistoryOptions(
    {
      points: data,
      metric: "expenses",
      colors,
      categories,
      currencyFormatter: new Intl.NumberFormat("en-US"),
      locale: "en-US",
    },
    englishReportT,
  );
  const view = interactiveOptions(options, "2026-01", "black", select);
  expect(view.series).toHaveLength(2);
  for (const bar of view.series!) {
    if (bar.type !== "bar") throw new Error("Expected stack");
    expect(bar.stacked).toBe(true);
    const click = bar.listeners!.seriesNodeClick!;
    const render = bar.tooltip!.renderer!;
    click({ datum: data[0] } as Parameters<typeof click>[0]);
    expect(
      render({ datum: data[0] } as Parameters<typeof render>[0]),
    ).toMatchObject({ data: [{ value: "3" }, { value: "2" }, { value: "1" }] });
  }
  expect(select.mock.calls).toEqual([["2026-01"], ["2026-01"]]);
  expect(categories.drill).not.toHaveBeenCalled();
});

test("outlines the chosen bar, shades a zero category and restores report emphasis on clear", () => {
  const options = chart("expenses");
  const select = vi.fn();
  const view = (value?: string) =>
    interactiveOptions(options, value, colors.chartTextColor, select);
  const selected = view("2026-01");
  const bars = selected.series![0];
  if (bars.type !== "bar") throw new Error("Expected bars");
  const style = bars.itemStyler!;
  const click = bars.listeners!.seriesNodeClick!;
  click({ datum: points[0] } as Parameters<typeof click>[0]);
  expect(select).toHaveBeenCalledWith("2026-01");
  expect(
    style({ datum: points[0] } as Parameters<typeof style>[0]),
  ).toMatchObject({
    stroke: colors.chartTextColor,
    strokeWidth: 3,
    fillOpacity: 1,
    fill: colors.negativeMarkerColor,
  });
  expect(bars.highlight).toEqual(options.series![0].highlight);
  expect(selected.axes?.y).toEqual(options.axes?.y);
  expect(view("2026-02").axes?.x?.crossLines).toMatchObject([
    { range: ["Feb", "Feb"] },
  ]);
  const cleared = view();
  expect(cleared.axes?.x?.crossLines).toBeUndefined();
  const original = cleared.series![0];
  if (original.type !== "bar") throw new Error("Expected bars");
  expect(
    original.itemStyler!({ datum: points[0] } as Parameters<typeof style>[0]),
  ).toMatchObject({ stroke: colors.negativeMarkerColor });
});

test("rings only the chosen close and preserves sign colors, hover, and the current-period marker", () => {
  const options = chart("netWorth");
  const view = interactiveOptions(
    options,
    "2026-01",
    colors.chartTextColor,
    vi.fn(),
  );
  const area = view.series![0];
  if (area.type !== "area") throw new Error("Expected balances");
  expect(area.highlight).toEqual(options.series![0].highlight);
  const style = area.marker!.itemStyler!;
  const marker = (datum: (typeof points)[number]) =>
    style({ datum } as Parameters<typeof style>[0]);
  expect(marker(points[0])).toMatchObject({
    fill: colors.negativeMarkerColor,
    stroke: colors.chartTextColor,
    size: 14,
  });
  expect(marker(points[1])).toMatchObject({
    stroke: colors.positiveMarkerColor,
  });
  expect(marker(points[2])).toMatchObject({ fill: colors.positiveMarkerColor });
});
