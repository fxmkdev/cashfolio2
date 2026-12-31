import { describe, expect, test } from "vitest";
import { validateHistoryInput } from "./history/period-history-input";
import { COMPARISON_YEARS } from "../../shared/reporting/yearly-comparisons";
import { resolveSelections } from "./base-data/period-base-data-selections";
import { resolvePeriodSelection } from "./period-selection";
import { shouldIncludeTransactionForPeriod } from "./period-helpers";
import { comparisonPeriods } from "../../shared/reporting/comparison-periods";

test("limits explicit comparisons to one validated window", () => {
  const data = {
    accountBookId: "book",
    granularity: "year",
    comparisonPeriod: "2025",
    comparisonMode: "lastYear",
    pageSize: 1,
  };
  expect(validateHistoryInput(data)).toMatchObject(data);
  for (const overrides of [
    { comparisonPeriod: undefined },
    { pageSize: 3 },
    { comparisonMode: "years_2022-01-01_2022-05-01" },
    { comparisonMode: "whatever" },
  ]) {
    expect(() => validateHistoryInput({ ...data, ...overrides })).toThrow(
      "Invalid History comparison mode",
    );
  }
});
const now = new Date("2026-07-15");
function resolve(periodValue: string, start = "2012-07-15", today = now) {
  return resolveSelections([periodValue], new Date(start), undefined, today)[0];
}

describe("complete UTC years", () => {
  test.each([
    [3, 2023, 36],
    [5, 2021, 60],
    [10, 2016, 120],
  ])("resolves %i years", (years, start, months) => {
    for (const periodValue of [`last-${years}-years`, `${years}y-2025`]) {
      const selection = resolve(periodValue);
      expect(selection).toMatchObject({
        periodValue,
        granularity: "multi-year",
        month: null,
        year: 2025,
        label: `${start}–2025`,
        multiYear: {
          requestedYears: years,
          yearCount: years,
          monthCount: months,
        },
        from: new Date(`${start}-01-01`),
        initialHoldingDate: new Date(`${start - 1}-12-31`),
        to: new Date("2025-12-31"),
        queryEndExclusive: new Date("2026-01-01"),
      });
      expect(
        comparisonPeriods(
          selection.to.toISOString(),
          selection.granularity,
          selection.minPeriodDate.toISOString(),
        ),
      ).toEqual([]);
    }
  });

  test("rejects requests for multiple previous multi-year windows", () => {
    expect(() =>
      validateHistoryInput({
        accountBookId: "book",
        granularity: "year",
        comparisonPeriod: "5y-2025",
        pageSize: COMPARISON_YEARS,
      }),
    ).toThrow("Invalid History comparison period.");
  });

  test("includes leap day and the final booking day without the next January", () => {
    const { from: periodStart, queryEndExclusive: periodEndExclusive } =
      resolve("5y-2025");
    const included = (date: string) =>
      shouldIncludeTransactionForPeriod({
        periodStart,
        periodEndExclusive,
        bookingDates: [new Date(date)],
      });
    expect(included("2020-12-31")).toBe(false);
    expect(included("2021-01-01")).toBe(true);
    expect(included("2024-02-29")).toBe(true);
    expect(included("2025-12-31")).toBe(true);
    expect(included("2026-01-01")).toBe(false);
  });

  test.each(["2025-12-31T15:59:59-08:00", "2026-01-01T08:59:59+09:00"])(
    "moves only at the UTC boundary from %s",
    (instant) => {
      const before = new Date(instant);
      const after = new Date(before.getTime() + 1000);
      expect(resolve("last-5-years", undefined, before).year).toBe(2024);
      expect(resolve("last-5-years", undefined, after).year).toBe(2025);
      expect(resolve("5y-2024", undefined, before)).toEqual(
        resolve("5y-2024", undefined, after),
      );
    },
  );

  test.each([
    ["2023-01-01", 3],
    ["2023-01-02", 2],
    ["2024-02-29", 1],
    ["2025-01-02", 0],
    ["2026-01-01", 0],
  ] as const)("counts whole years from %s", (start, yearCount) => {
    const span = resolve("last-5-years", start);
    expect(span.multiYear).toEqual({
      requestedYears: 5,
      yearCount,
      monthCount: yearCount * 12,
    });
    expect(span.isBeforeAccountBookStart).toBe(yearCount === 0);
    if (!yearCount) expect(span.from).toEqual(span.queryEndExclusive);
  });

  test("clamps end years on both sides, never includes the current year, and defaults malformed links", () => {
    expect(resolve("5y-2030")).toMatchObject({
      periodValue: "5y-2025",
      year: 2025,
    });
    expect(resolve("5y-2020", "2023-07-15")).toMatchObject({
      periodValue: "5y-2024",
      label: "2024",
      multiYear: { yearCount: 1 },
    });
    for (const periodValue of [
      "last-7-years",
      "4y-2025",
      "10y-0100",
      "5y-10000",
    ]) {
      expect(resolvePeriodSelection({ periodValue, now }).periodValue).toBe(
        "last-month",
      );
    }
  });
});

test.each([
  "5y-2025",
  "years_2022-01-01_2025-12-31",
  "months_2025-12-01_2026-02-28",
])("accepts a single previous range for %s", (comparisonPeriod) => {
  const data = {
    accountBookId: "book",
    granularity: "year",
    comparisonPeriod,
    pageSize: 1,
  };
  expect(validateHistoryInput(data)).toMatchObject(data);
});

test("resolves partial report days before pinning the exact range for later reads", () => {
  const active = resolve("months_2026-01-01_2026-07-31", "2026-01-12");
  expect(active.from).toEqual(new Date("2026-01-12"));
  expect(active.queryEndExclusive).toEqual(now);
  expect(active.multiYear).toMatchObject({
    pin: "months_2026-01-12_2026-07-14",
    monthCount: 0,
    partialYears: true,
  });
  const reloaded = resolve(
    "months_2026-01-12_2026-07-14",
    "2026-01-12",
    new Date("2026-08-01"),
  );
  expect(reloaded.to).toEqual(active.to);
  expect(() => resolve("years_2010-01-01_2011-12-31")).toThrow(/bounds/);
});
