import { expect, it } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import {
  chartBounds,
  panRange,
  rangePresets,
  type ChartMode,
} from "./chart-range";
import { historyBatch } from "./card.story-fixtures";
import { annualFixture } from "./annual-history.test-support";

it.each<[ChartMode, number, string[]]>([
  ["months", 12, ["3M", "6M", "All"]],
  ["months", 37, ["3M", "6M", "1Y", "3Y", "All"]],
  ["years", 10, ["3Y", "5Y", "All"]],
  ["years", 11, ["3Y", "5Y", "10Y", "All"]],
  ["monthContext", 12, ["3 Months", "6 Months", "12 Months"]],
  ["monthContext", 8, ["3 Months", "6 Months", "8 Months"]],
  ["monthContext", 3, ["3 Months"]],
  ["yearContext", 4, ["1 Prior Period", "2 Prior Periods", "3 Prior Periods"]],
  ["yearContext", 1, []],
])(
  "only offers distinct %s ranges that fit %i points",
  (mode, count, expected) => {
    expect(
      rangePresets(mode, count, englishReportT).map((p) => p.label),
    ).toEqual(expected);
  },
);

it("keeps zero months and gaps within the actual book bounds", () => {
  const points = historyBatch.points.map((point) => ({ ...point, income: 0 }));
  points[2].valuation = { income: "unavailable" };
  expect(chartBounds(points, "2026-02-15", "months")).toEqual({
    offset: 1,
    count: 2,
    context: false,
    start: 0,
    end: 2,
  });
  expect(chartBounds([], "2026-02-15", "months").end).toBe(0);
});

it("moves a window without resizing or crossing either report boundary", () => {
  const { batch } = annualFixture(10, 10);
  const selection = panRange(7, 10, 10, -4);
  expect(
    chartBounds(batch.points, "2010-01-01", "years", selection),
  ).toMatchObject({ start: 3, end: 6 });
  expect(panRange(3, 6, 10, -20)).toEqual({ size: 3, skip: 7 });
  expect(panRange(3, 6, 10, 20)).toEqual({ size: 3, skip: 0 });
});

it("anchors a lookback at the selected point and clamps to the metric's eligible history", () => {
  const range = { size: 2, skip: 1 };
  expect(
    chartBounds(historyBatch.points, "2025-01-01", "yearContext", range),
  ).toMatchObject({ start: 1, end: 3 });
  expect(
    chartBounds(
      historyBatch.points.slice(-1),
      "2025-01-01",
      "yearContext",
      range,
    ),
  ).toMatchObject({ start: 0, end: 1 });
});
