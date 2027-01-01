import { expect, it } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { contextCount, rangePresets } from "./chart-range";
import { olderBook } from "./card.story-fixtures";
import { yearlyComparisons } from "@/shared/reporting/yearly-comparisons";

it.each<[boolean, number, string[]]>([
  [true, 61, ["6M", "1Y", "3Y", "5Y", "All"]],
  [true, 36, ["6M", "1Y", "All"]],
  [true, 8, ["6M", "All"]],
  [true, 6, ["All"]],
  [false, 11, ["3Y", "5Y", "10Y", "All"]],
  [false, 5, ["3Y", "All"]],
  [false, 1, ["All"]],
])(
  "offers only distinct ranges within the book (monthly %s, count %i)",
  (monthly, count, labels) => {
    const options = rangePresets(monthly, count, englishReportT);
    expect(options.map((p) => p.label)).toEqual(labels);
    expect(options.at(-1)?.size).toBe(count);
  },
);

it("includes the opening month and the selected partial month", () => {
  expect(
    contextCount(
      {
        ...olderBook,
        selectedGranularity: "month",
        minBookingDate: "2025-08-31",
      },
      "expenses",
    ),
  ).toBe(8);
});

it.each([
  ["year", "2021-02-01", 5, 6],
  ["year", "2021-05-01", 5, 5],
  ["rolling", "2021-04-01", 5, 5],
  ["rolling", "2021-05-01", 4, 5],
  ["rolling", "2025-05-01", 1, 1],
] as const)(
  "counts only eligible %s windows from %s",
  (selectedGranularity, minBookingDate, flow, balance) => {
    const report = {
      ...olderBook,
      selectedGranularity,
      minBookingDate,
      periodDateRange: { from: "2025-04-01", to: "2026-03-31" },
    };
    expect(contextCount(report, "income")).toBe(flow);
    expect(contextCount(report, "assets")).toBe(balance);
  },
);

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
