import { expect, test } from "vitest";
import type { AgCartesianChartOptions } from "ag-charts-community";
import { withChartSelection } from "./-chart-selection";

const theme = { params: { foregroundColor: "#eee" } };
const outline = { stroke: "#eee", strokeWidth: 3, fillOpacity: 1 };
const band = [{ range: ["a", "a"], fill: "#eee", fillOpacity: 0.09 }];
const category = { type: "category" } as const;
const value = {
  type: "number" as const,
  crossLines: [{ type: "line" as const, value: 0 }],
};
const bar = { type: "bar", xKey: "id", yKey: "amount" } as const;

test("marks the selected horizontal bar by ID and clears without changing comparisons", () => {
  const options: AgCartesianChartOptions = {
    theme,
    axes: { x: value, y: category },
    series: ["a", "b"].map((id) => ({
      ...bar,
      direction: "horizontal",
      data: [{ id, label: "Same" }],
    })),
  };
  const selected = withChartSelection(options, "a");
  expect(selected).toMatchObject({
    axes: { x: value, y: { crossLines: band } },
  });
  const styles = selected.series?.map((series) => {
    if (series.type !== "bar") throw new Error("Expected a bar");
    const style = series.itemStyler!;
    return style({ datum: series.data![0] } as Parameters<typeof style>[0]);
  });
  expect(styles).toEqual([outline, undefined]);
  expect(withChartSelection(options)).toBe(options);
  expect(options.axes?.y?.crossLines).toBeUndefined();
  expect(options.series![0]).not.toHaveProperty("itemStyler");
});

test("keeps signed colors and the zero line on the single gain/loss bar", () => {
  const chart = withChartSelection(
    {
      theme,
      axes: { x: category, y: value },
      series: [{ ...bar, itemStyler: () => ({ fill: "red", stroke: "red" }) }],
    },
    "a",
  );
  expect(chart).toMatchObject({ axes: { x: { crossLines: band }, y: value } });
  const series = chart.series![0];
  if (series.type !== "bar") throw new Error("Expected a bar");
  const style = series.itemStyler!;
  expect(style({ datum: { id: "a" } } as Parameters<typeof style>[0])).toEqual({
    fill: "red",
    ...outline,
  });
});

test("marks either waterfall sign and leaves aggregate columns alone", () => {
  const chart = withChartSelection(
    {
      theme,
      axes: { x: category, y: value },
      series: [
        {
          type: "waterfall",
          xKey: "id",
          yKey: "amount",
          item: { total: { fill: "gray" } },
        },
      ],
    },
    "a",
  );
  const series = chart.series![0];
  if (series.type !== "waterfall") throw new Error("Expected a waterfall");
  expect(series.item?.total).toEqual({ fill: "gray" });
  for (const sign of ["positive", "negative"] as const) {
    const style = series.item![sign]!.itemStyler!;
    expect(
      style({ datum: { id: "a" } } as Parameters<typeof style>[0]),
    ).toEqual(outline);
  }
});

test("outlines only the selected allocation slice", () => {
  const chart = withChartSelection(
    {
      theme,
      series: [{ type: "donut", angleKey: "amount" }],
    },
    "a",
  );
  const series = chart.series![0];
  if (series.type !== "donut") throw new Error("Expected a donut");
  const style = series.itemStyler!;
  const slice = (id: string) =>
    style({ datum: { id } } as Parameters<typeof style>[0]);
  expect(slice("a")).toEqual(outline);
  expect(slice("b")).toBeUndefined();
});
