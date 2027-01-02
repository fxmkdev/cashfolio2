import { expect, it } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import {
  historyCalendar,
  rangePresets,
  zoomRatio,
  navigatorDates,
} from "./chart-range";
import { historyBatch, olderBook } from "./card.story-fixtures";
import { yearlyComparisons } from "@/shared/reporting/yearly-comparisons";

const overview = {
  ...olderBook,
  minBookingDate: "2019-03-14",
  periodDateRange: { from: "2025-01-01", to: "2025-12-31" },
};
const calendar = historyCalendar({ overview, base: historyBatch }, false);
it("anchors durations on the report and extends All through yesterday", () => {
  expect(
    rangePresets(calendar, englishReportT).map((p) => [p.value, p.dates]),
  ).toEqual([
    ["Report", overview.periodDateRange],
    ["6M", { from: "2025-07-01", to: "2025-12-31" }],
    ["3Y", { from: "2023-01-01", to: "2025-12-31" }],
    ["5Y", { from: "2021-01-01", to: "2025-12-31" }],
    ["All", { from: "2019-03-14", to: "2026-03-27" }],
  ]);
});
it.each([
  {
    yearly: false,
    from: "2025-06-01",
    to: "2025-06-30",
    value: "6M",
    start: "2025-01-01",
    end: "2025-06-30",
  },
  {
    yearly: true,
    from: "2025-01-01",
    to: "2025-12-31",
    value: "3Y",
    start: "2023-01-01",
    end: "2025-12-31",
  },
  {
    yearly: false,
    from: "2019-04-01",
    to: "2019-04-30",
    value: "6M",
    start: "2019-03-14",
    end: "2019-08-31",
  },
  {
    yearly: true,
    from: "2019-01-01",
    to: "2019-12-31",
    value: "3Y",
    start: "2019-03-14",
    end: "2021-12-31",
  },
  {
    yearly: false,
    from: "2019-01-01",
    to: "2019-03-31",
    value: "6M",
    start: "2019-03-14",
    end: "2019-08-31",
  },
])(
  "defaults to $value for $from through $to after clipping to book opening",
  ({ yearly, from, to, value, start, end }) => {
    const c = historyCalendar(
      {
        overview: { ...overview, periodDateRange: { from, to } },
        base: historyBatch,
      },
      yearly,
    );
    const presets = rangePresets(c, englishReportT);
    expect(presets[0]).toMatchObject({
      value,
      dates: { from: start, to: end },
    });
    expect(presets.map((p) => p.value)).not.toContain("Report");
    if (start === c.domain.from)
      expect(presets.map((p) => p.value)).toEqual([value, "All"]);
  },
);
it("uses All when the book is shorter than six months", () => {
  const c = historyCalendar(
    {
      overview: {
        ...olderBook,
        minBookingDate: "2026-01-12",
        periodDateRange: { from: "2026-03-01", to: "2026-03-27" },
      },
      base: historyBatch,
    },
    false,
  );
  expect(rangePresets(c, englishReportT)).toMatchObject([
    { value: "All", dates: c.domain },
  ]);
});
it("uses All once when three years including the partial opening year cover the book", () => {
  const years = historyCalendar(
    {
      overview: {
        ...overview,
        minBookingDate: "2023-03-01",
        maxDate: "2026-01-01",
      },
      base: historyBatch,
    },
    true,
  );
  expect(rangePresets(years, englishReportT).map((p) => p.value)).toEqual([
    "All",
  ]);
  expect(years.count).toBe(3);
});
it.each([true, false])(
  "restores single units and arbitrary spans (yearly %s)",
  (yearly) => {
    const c = historyCalendar({ overview, base: historyBatch }, yearly);

    for (const dates of [
      c.domain,
      c.report,
      c.span(1, 1),
      c.span(0, 2),
      c.span(2, c.count - 1),
    ]) {
      const ratio = zoomRatio(c, dates);
      expect(navigatorDates(c, ratio.start, ratio.end)).toEqual(dates);
    }
  },
);
it("keeps the original report boundaries for calendar years crossing a rolling period", () => {
  const periodDateRange = { from: "2024-07-01", to: "2025-06-30" };
  const c = historyCalendar(
    { overview: { ...overview, periodDateRange }, base: historyBatch },
    true,
  );
  expect(c.snap(c.report)).toEqual({ from: "2024-01-01", to: "2025-12-31" });
  expect(rangePresets(c, englishReportT)[0].value).toBe("Report");
  expect(c.report).toEqual(periodDateRange);
});
it("keeps leap-day cutoffs anchored on the selected year across pages", () => {
  const prior = yearlyComparisons("2028-02-29", false, "2000-01-01", 3, 2);
  expect(prior.map((p) => p.to)).toEqual(["2023-02-28", "2024-02-29"]);
  expect(yearlyComparisons("2028-02-29", true, "2000-01-01", 3, 1)).toEqual([
    {
      periodValue: "12m-2024-02",
      from: "2023-03-01",
      to: "2024-02-29",
    },
  ]);
});
