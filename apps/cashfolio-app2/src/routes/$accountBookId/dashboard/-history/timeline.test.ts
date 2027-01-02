import { timelineOptions } from "./timeline-options";
import { expect, it, vi } from "vitest";
import { historyBatch, olderBook } from "./card.story-fixtures";
import { historyCalendar } from "./chart-range";
import {
  calendarPoints,
  missingPage,
  type ContextSource,
} from "./context-page";
import { historyLines } from "./history-lines";
import { monthlyContributions } from "./use-timeline-lines";
import { pointsInRange } from "./use-lookback";
import type { LoadReportHistory } from "./use-report-history";

const source: ContextSource = {
  overview: { ...olderBook, maxDate: "2026-03-28" },
  accountBookId: "book",
  locale: "en-US",
  base: historyBatch,
  view: { metric: "expenses", scope: "total" },
};
const calendar = historyCalendar(source, false);
const cache = calendarPoints(calendar, historyBatch.points);
it("reuses exact actuals and bounds a jump by the newest missing run", () => {
  const dates = calendar.span(0, calendar.count - 1);
  const last = calendar.index("2025-12-01");
  expect(missingPage(calendar, cache, dates)).toEqual({
    left: last - 23,
    last,
  });
  const split = new Map(cache);
  split.set(last - 2, historyBatch.points[0]);
  expect(missingPage(calendar, split, dates)).toEqual({ left: last - 1, last });
  expect(pointsInRange(calendar, cache, dates)).toEqual([]);
  expect(pointsInRange(calendar, cache, calendar.report)).toEqual(
    historyBatch.points,
  );
  expect(missingPage(calendar, cache, calendar.report)).toBeUndefined();
});
it("does not seed the viewport with clipped report amounts or the wrong unit", () => {
  const [jan, feb] = historyBatch.points;
  expect(
    calendarPoints(calendar, [
      { ...jan, periodStartDate: "2026-01-05" },
      { ...feb, periodEndDate: "2026-02-25" },
    ]).size,
  ).toBe(0);
  expect(
    calendarPoints(historyCalendar(source, true), historyBatch.points).size,
  ).toBe(0);
});
it("keeps cumulative amounts stable after zooming and leaves later months blank", () => {
  const [jan, feb, march] = historyBatch.points;
  const values = historyLines(olderBook, "expenses", [feb, march], [], {
    rolling: false,
    cumulative: true,
    contributions: [jan, feb],
  });
  expect(values.map((v) => v.cumulative?.value)).toEqual([4300, undefined]);
});
it("uses earlier report years and exact clipped contributions for a monthly zoom", async () => {
  const [jan, feb] = historyBatch.points;
  const year = {
    ...jan,
    periodValue: "2025",
    periodStartDate: "2025-01-01",
    periodEndDate: "2025-12-31",
  };
  const annual = {
    ...source,
    overview: {
      ...olderBook,
      periodDateRange: { from: "2025-01-01", to: "2026-02-14" },
    },
    base: { ...historyBatch, points: [year] },
  };
  const calendar = historyCalendar(annual, false);
  const loadHistory = vi.fn<LoadReportHistory>(async ({ data }) => {
    const [, from, to] = data.lifetimePeriod!.split("_");
    return {
      ...historyBatch,
      points: [
        {
          ...(from === "2026-01-01" ? jan : feb),
          periodStartDate: from,
          periodEndDate: to,
        },
      ],
    };
  });
  const signal = new AbortController().signal;
  const shown = { from: "2026-02-01", to: "2026-02-28" };
  const result = await monthlyContributions(
    { ...annual, loadHistory },
    { calendar, shown, cache: new Map() },
    signal,
  );
  expect(result?.map((p) => p.periodEndDate)).toEqual([
    "2025-12-31",
    "2026-01-31",
    "2026-02-14",
  ]);
  expect(loadHistory).toHaveBeenCalledTimes(2);
  expect(
    await monthlyContributions(
      annual,
      { calendar, shown, cache: new Map() },
      signal,
    ),
  ).toBeNull();
  expect(
    await monthlyContributions(
      annual,
      { calendar, shown: calendar.span(0, 1), cache },
      signal,
    ),
  ).toEqual([]);
});
it("reuses monthly contributions already present in the verified window", async () => {
  expect(
    await monthlyContributions(
      source,
      { calendar, shown: calendar.report, cache },
      new AbortController().signal,
    ),
  ).toEqual(historyBatch.points);
});

it.each([false, true])(
  "labels a January 1 balance close in UTC and the active locale (yearly %s)",
  (yearly) => {
    const close = new Date("2026-01-01T00:00:00Z");
    const options = timelineOptions(
      {
        data: [{ periodEndDate: "2026-01-01", periodMetricDate: close }],
        series: [
          { type: "area", xKey: yearly ? "year" : "month", yKey: "netWorth" },
        ],
      },
      historyCalendar(source, yearly),
      "blue",
      "es-ES",
    );
    const formatter = options.axes?.x?.label?.formatter;
    if (!formatter) throw new Error("Expected a date formatter");
    const value = options.data![0][yearly ? "year" : "month"];
    expect(formatter({ value } as Parameters<typeof formatter>[0])).toBe(
      yearly ? "2026" : "ene 2026",
    );
  },
);
