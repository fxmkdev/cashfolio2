import { expect, it } from "vitest";
import { comparisonPeriods } from "@/shared/reporting/comparison-periods";
import { comparisonOptions } from "./-comparison-options";

const report = {
  periodDateRange: { from: "2026-03-01", to: "2026-03-17" },
  minBookingDate: "2025-12-15",
};

it("offers earlier full months newest first in the user locale", () => {
  expect(
    comparisonOptions({ ...report, selectedGranularity: "month" }, "de-DE"),
  ).toEqual([
    { value: "2026-02", label: "Februar 2026" },
    { value: "2026-01", label: "Januar 2026" },
  ]);
});

it("covers years beyond History and rolling windows ending in other months", () => {
  const annual = comparisonOptions(
    { ...report, selectedGranularity: "year", minBookingDate: "2020-01-01" },
    "en-US",
  );
  expect(annual.map(({ value }) => value)).toEqual([
    "2025",
    "2024",
    "2023",
    "2022",
    "2021",
    "2020",
  ]);
  const rolling = comparisonOptions(
    {
      ...report,
      selectedGranularity: "rolling",
      minBookingDate: "2025-02-01",
      periodDateRange: { from: "2025-04-01", to: "2026-03-31" },
    },
    "en-US",
  );
  expect(rolling.map(({ value }) => value)).toEqual([
    "12m-2026-02",
    "12m-2026-01",
  ]);
  expect(rolling[0].label).toBe("Mar 2025 – Feb 2026");
  expect(
    comparisonOptions(
      { ...report, selectedGranularity: "multi-year" },
      "en-US",
    ),
  ).toEqual([]);
});

it("matches cutoff dates and complete months across leap years", () => {
  const start = "2018-01-01";
  expect(comparisonPeriods("2026-02-28", "month", start, "2024-02")[0].to).toBe(
    "2024-02-29",
  );
  expect(comparisonPeriods("2026-03-30", "month", start, "2023-02")[0].to).toBe(
    "2023-02-28",
  );
  expect(comparisonPeriods("2024-02-29", "year", start, "2019")[0].to).toBe(
    "2019-02-28",
  );
  expect(
    comparisonPeriods("2026-01-31", "rolling", start, "12m-2024-02"),
  ).toEqual([
    { periodValue: "12m-2024-02", from: "2023-03-01", to: "2024-02-29" },
  ]);
});

it.each(["2025-12", "2026-03", "2026-04", "2025", "12m-2025-12"] as const)(
  "excludes incompatible baseline %s",
  (period) => {
    expect(
      comparisonPeriods(
        report.periodDateRange.to,
        "month",
        report.minBookingDate,
        period,
      ),
    ).toEqual([]);
  },
);
