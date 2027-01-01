import { describe, expect, test } from "vitest";
import {
  getPeriodValue,
  isPeriodSearchValue,
  parsePeriodSearch,
} from "./report-period-search";

describe("isPeriodSearchValue", () => {
  test("accepts preset values", () => {
    expect(isPeriodSearchValue("mtd")).toBe(true);
    expect(isPeriodSearchValue("ytd")).toBe(true);
    expect(isPeriodSearchValue("last-month")).toBe(true);
    expect(isPeriodSearchValue("last-year")).toBe(true);
    expect(parsePeriodSearch({ period: " 12M-2026-06 " })).toEqual({
      period: "12m-2026-06",
    });
    expect(isPeriodSearchValue("12m-2026-00")).toBe(false);
  });

  test("accepts explicit month and year values", () => {
    expect(isPeriodSearchValue("2026-01")).toBe(true);
    expect(isPeriodSearchValue("2026")).toBe(true);
  });

  test("rejects invalid values", () => {
    expect(isPeriodSearchValue("0099")).toBe(false);
    expect(isPeriodSearchValue("0100")).toBe(false);
    expect(isPeriodSearchValue("0099-01")).toBe(false);
    expect(isPeriodSearchValue("0100-01")).toBe(false);
    expect(isPeriodSearchValue("2026-13")).toBe(false);
    expect(isPeriodSearchValue("2026-00")).toBe(false);
    expect(isPeriodSearchValue("bad")).toBe(false);
    expect(isPeriodSearchValue(123)).toBe(false);
  });
});

describe("parsePeriodSearch", () => {
  test.each([3, 5, 10])(
    "accepts only the period for %i-year links",
    (years) => {
      const period = `last-${years}-years`;
      expect(parsePeriodSearch({ period, showAs: "monthly" })).toEqual({
        period,
      });
      expect(parsePeriodSearch({ period: ` ${years}Y-2025 ` })).toEqual({
        period: `${years}y-2025`,
      });
    },
  );

  test.each([
    "last-4-years",
    "4y-2025",
    "05y-2025",
    "5y-0999",
    "10y-10000",
    "3y-2025-01",
  ])("drops invalid span %s", (period) => {
    expect(parsePeriodSearch({ period }).period).toBeUndefined();
  });

  test("keeps valid period values", () => {
    expect(parsePeriodSearch({ period: 2025 })).toEqual({ period: "2025" });
    expect(parsePeriodSearch({ period: 123 }).period).toBeUndefined();
    expect(parsePeriodSearch({ period: "ytd" })).toEqual({
      period: "ytd",
    });
    expect(parsePeriodSearch({ period: "2026-02" })).toEqual({
      period: "2026-02",
    });
  });

  test("normalizes case and trims whitespace", () => {
    expect(parsePeriodSearch({ period: "  LAST-MONTH " })).toEqual({
      period: "last-month",
    });
  });

  test("ignores legacy drill-path values", () => {
    expect(
      parsePeriodSearch({
        period: "2026-02",
        expensePath: "group:a,group:b",
        incomePath: "group:i1",
        assetPath: "group:a1",
        liabilityPath: "group:l1",
      }),
    ).toEqual({
      period: "2026-02",
    });
  });

  test("drops invalid values", () => {
    expect(parsePeriodSearch({ period: "unexpected" })).toEqual({
      period: undefined,
    });
  });
});

describe("getPeriodValue", () => {
  test.each([
    ["2026-12-31T23:59:59Z", "12m-2026-11"],
    ["2027-01-01T00:00:00Z", "12m-2026-12"],
    ["2027-02-15T11:30:00Z", "12m-2027-01"],
  ])(
    "ends the default window at the last closed UTC month on %s",
    (now, expected) => {
      const today = new Date(now);
      expect(getPeriodValue(parsePeriodSearch({}), today)).toBe(expected);
      expect(
        getPeriodValue(parsePeriodSearch({ period: "last-12-months" }), today),
      ).toBe(expected);
    },
  );

  test("returns provided value when valid", () => {
    expect(getPeriodValue(parsePeriodSearch({ period: "last-month" }))).toBe(
      "last-month",
    );
    expect(getPeriodValue(parsePeriodSearch({ period: "12m-2025-04" }))).toBe(
      "12m-2025-04",
    );
    expect(getPeriodValue(parsePeriodSearch({ period: "2026" }))).toBe("2026");
  });
});
