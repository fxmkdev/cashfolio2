import { comparisonRange } from "./comparison-calendar";
import { expect, test } from "vitest";
import { parseCalendarRange, resolveCalendarRange } from "./calendar-range";
import { comparisonPeriods } from "./comparison-periods";
import { periodDisplayUnits } from "./period-display";
import { normalizeExplicitPeriodValue } from "./period";

test.each([
  "months_2025-02-29_2025-03-31",
  "years_2024-02-01_2024-01-31",
  "months_2025-04-01_2025-05-31_extra",
  "weeks_2025-01-01_2025-12-31",
])("rejects invalid range %s", (value) => {
  expect(normalizeExplicitPeriodValue(value)).toBeUndefined();
});

test.each(["months", "years"] as const)(
  "keeps %s as the selected unit over four calendar years",
  (unit) => {
    const value = unit + "_2022-01-01_2025-12-31";
    const { multiYear } = resolveCalendarRange(parseCalendarRange(value)!);
    expect(multiYear).toMatchObject({
      pin: value,
      rangeUnit: unit,
      yearCount: 4,
      monthCount: 48,
    });
    expect(periodDisplayUnits(multiYear)).toEqual({
      units: ["total", "annualAverage", "monthlyAverage"],
      defaultUnit: unit === "years" ? "annualAverage" : "total",
    });
    expect(
      comparisonPeriods(
        "2025-12-31",
        "multi-year",
        "2018-01-01",
        undefined,
        comparisonRange(multiYear, "2022-01-01"),
      ),
    ).toEqual([
      {
        periodValue: unit + "_2018-01-01_2021-12-31",
        from: "2018-01-01",
        to: "2021-12-31",
      },
    ]);
  },
);

test("eligibility uses the actual dates, including opening and current months", () => {
  for (const to of ["2026-07-14", "2026-07-31"]) {
    const from = "2025-09-01";
    const { multiYear } = resolveCalendarRange(
      parseCalendarRange("months_" + from + "_" + to)!,
    );
    const whole = to.endsWith("31");
    expect(periodDisplayUnits(multiYear).units).toEqual(
      whole ? ["total", "monthlyAverage"] : ["total"],
    );
    expect(
      comparisonPeriods(
        to,
        "multi-year",
        "2020-01-01",
        undefined,
        comparisonRange(multiYear, from),
      ),
    ).toEqual([
      expect.objectContaining({
        from: "2024-10-01",
        to: whole ? "2025-08-31" : "2025-08-14",
      }),
    ]);
  }
});
