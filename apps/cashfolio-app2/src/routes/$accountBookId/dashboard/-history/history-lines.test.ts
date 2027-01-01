import { it, expect } from "vitest";
import { DEFAULT_THEME } from "@mantine/core";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { Temporal } from "@/shared/temporal";
import { resolveCalendarRange } from "@/shared/reporting/calendar-range";
import { annualFixture } from "./annual-history.test-support";
import {
  historyBatch,
  olderBook,
  overview,
  monthlyActuals,
} from "./card.story-fixtures";
import { historyLines, rollingHistoryRange } from "./history-lines";
import { historyLineModel } from "./line-series";
import { earlierAverageRange, reportHistoryOptions } from "./monthly-history";
import {
  annualHistoryWindow,
  loadAnnualHistory,
  sameHistorySnapshot,
} from "./annual-history";

const both = { rolling: true, cumulative: true };
const points = historyBatch.points;

it("starts at the report, includes refunds and partial months, and shortens only at book opening", () => {
  const results = historyLines(overview, "savings", points, [], both);
  expect(results.map((row) => row.cumulative?.value)).toEqual([
    1000, 700, 2500,
  ]);
  expect(results.map((row) => row.rolling)).toEqual([
    { count: 1, value: 1000 },
    { count: 2, value: 350 },
    undefined,
  ]);
  expect(rollingHistoryRange(overview)).toBeUndefined();
  expect(
    historyLines(
      { ...overview, minBookingDate: "2026-01-02" },
      "savings",
      points,
      [],
      both,
    ).map((row) => row.rolling?.value),
  ).toEqual([undefined, -300, undefined]);
});

it("only requests the missing prefix and leaves dependent points empty while loading", () => {
  const extra = earlierAverageRange(olderBook);
  expect(rollingHistoryRange(olderBook, extra)?.periodDateRange).toEqual({
    from: "2025-02-01",
    to: "2025-02-28",
  });
  expect(rollingHistoryRange(olderBook)?.periodDateRange).toEqual({
    from: "2025-02-01",
    to: "2025-12-31",
  });
  const prior = monthlyActuals({
    before: "2026-01",
    pageSize: 10,
    granularity: "month",
    accountBookId: "book",
    locale: "en-US",
  }).points;
  const result = historyLines(olderBook, "savings", points, prior, both);
  expect(result[0].rolling).toBeUndefined();
  expect(result[1].rolling?.value).toBeCloseTo(10700 / 12);
  expect(result[1].cumulative?.value).toBe(700);
  expect(
    rollingHistoryRange({
      ...olderBook,
      periodDateRange: { from: "2026-01-15", to: "2026-02-27" },
    }),
  ).toBeUndefined();
});

it("uses a full prior month to seed a clipped custom range without adding it to cumulative", async () => {
  const periodDateRange = { from: "2026-01-15", to: "2026-03-27" };
  const { multiYear } = resolveCalendarRange({
    rangeUnit: "months",
    from: Temporal.PlainDate.from(periodDateRange.from),
    to: Temporal.PlainDate.from(periodDateRange.to),
  });
  const custom = {
    ...overview,
    periodDateRange,
    multiYear,
    selectedGranularity: "multi-year" as const,
  };
  const range = rollingHistoryRange(custom)!;
  expect(annualHistoryWindow(range)).toMatchObject({
    lifetimePeriod: "all-time_2026-01-01_2026-01-31",
    granularity: "month",
    before: "2026-02",
    pageSize: 1,
  });
  const seed = {
    ...historyBatch,
    scopeSelection: {
      ...historyBatch.scopeSelection,
      expenses: "account:inactive" as const,
    },
    points: [{ ...points[0], expenses: 0, periodStartDate: "2026-01-01" }],
  };
  const loaded = await loadAnnualHistory(
    range,
    async () => seed,
    "expenses",
    "account:inactive",
    "rolling",
  );
  expect(loaded).toBe(seed);
  const results = historyLines(
    custom,
    "expenses",
    points,
    loaded!.points,
    both,
  );
  expect(results.map((row) => row.rolling?.value)).toEqual([
    undefined,
    1400,
    undefined,
  ]);
  expect(results.map((row) => row.cumulative?.value)).toEqual([
    1500, 4300, 5500,
  ]);
  expect(
    await loadAnnualHistory(
      range,
      async () => seed,
      "expenses",
      "account:other",
      "rolling",
    ),
  ).toBeNull();
});

it("leaves gaps for missing valuations and recovers a five-year average after the gap", () => {
  const { overview, batch } = annualFixture(7);
  overview.minBookingDate = "2019-01-01";
  batch.points[0].valuation = { expenses: "partial" };
  batch.points[1].valuation = { expenses: "unavailable" };
  batch.points[2].valuation = { income: "unavailable" };
  const values = historyLines(overview, "expenses", batch.points, [], both);
  expect(values[0].rolling?.issue).toBe("partial");
  expect(values[5].rolling).toMatchObject({
    issue: "unavailable",
    value: null,
  });
  expect(values[6].rolling).toEqual({ count: 5, value: 240 });
  expect(values[6].cumulative).toMatchObject({
    issue: "unavailable",
    value: null,
  });
});

it("keeps a clipped year out of rolling averages and marks incomplete monthly figures", () => {
  const { overview, batch } = annualFixture(3);
  overview.periodDateRange.from = "2023-03-01";
  overview.minBookingDate = "2023-03-01";
  batch.points[2].periodEndDate = "2025-09-30";
  const values = historyLines(overview, "expenses", batch.points, [], both);
  expect(values.map((row) => row.rolling?.count)).toEqual([
    undefined,
    1,
    undefined,
  ]);
  const [first] = historyLines(
    olderBook,
    "savings",
    [{ ...points[0], incomplete: { flows: true, balances: false } }],
    [],
    both,
  );
  expect(first.cumulative?.issue).toBe("partial");
});

it("rejects mixed publication snapshots", () => {
  const freshness = {
    utcDay: "2026-03-28",
    publication: "2026-03-26",
    userId: "user",
    revision: historyBatch.revision,
    validUntil: 0,
  };
  expect(
    sameHistorySnapshot(
      { ...historyBatch, freshness },
      {
        ...historyBatch,
        freshness: { ...freshness, publication: "2026-03-27" },
      },
    ),
  ).toBe(false);
});

it("labels enabled lines with their actual windows and keeps the reference separate", () => {
  const currencyFormatter = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  });
  const lines = historyLineModel(
    overview,
    "savings",
    points,
    [],
    both,
    currencyFormatter,
    englishReportT,
  );
  const chart = reportHistoryOptions(
    {
      points,
      metric: "savings",
      average: 350,
      locale: "en-US",
      currencyFormatter,
      lines,
      colors: getDashboardChartThemeColors({
        theme: DEFAULT_THEME,
        isDarkMode: false,
      }),
    },
    englishReportT,
  );
  expect(chart.series?.map((s) => "yKey" in s && s.yKey)).toEqual([
    "savings",
    "rollingValue",
    "cumulativeValue",
  ]);
  expect(chart.axes?.y?.crossLines).toContainEqual(
    expect.objectContaining({ value: 350, lineDash: "dot" }),
  );
  expect(chart.data?.[2]).toMatchObject({
    cumulativeValue: 2500,
    rollingValue: null,
  });
  expect(lines.description).toContain("Rolling Average (2 months) $350.00");
  const tooltip = chart.series?.[1].tooltip?.renderer as (
    args: unknown,
  ) => unknown;
  expect(tooltip({ datum: chart.data?.[0] })).toMatchObject({
    heading: "January 2026",
    data: [{ label: "Rolling Average (1 month)", value: "$1,000.00" }],
  });
});

it("labels each annual line independently", () => {
  const { overview, batch } = annualFixture(2);
  const currency = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "EUR",
  });
  const lines = historyLineModel(
    overview,
    "expenses",
    batch.points,
    [],
    { rolling: true, cumulative: false },
    currency,
    englishReportT,
  );
  expect(lines.description).toContain("Rolling Average (2 years) €600.00");
  expect(lines.description).not.toContain("Cumulative");
  const cumulative = historyLineModel(
    overview,
    "expenses",
    batch.points,
    [],
    { rolling: false, cumulative: true },
    currency,
    englishReportT,
  );
  expect(cumulative.description).toContain("Cumulative €1,200.00");
  expect(cumulative.description).not.toContain("Rolling Average");
});
