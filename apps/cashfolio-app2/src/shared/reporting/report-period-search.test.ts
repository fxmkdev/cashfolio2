import { describe, expect, test } from "vitest";
import {
  getPeriodValue,
  isPeriodSearchValue,
  parsePeriodSearch,
} from "./report-period-search";
import { DEFAULT_PERIOD_VALUE } from "./period";

describe("isPeriodSearchValue", () => {
  test("accepts preset values", () => {
    expect(isPeriodSearchValue("mtd")).toBe(true);
    expect(isPeriodSearchValue("ytd")).toBe(true);
    expect(isPeriodSearchValue("last-month")).toBe(true);
    expect(isPeriodSearchValue("last-year")).toBe(true);
    expect(isPeriodSearchValue("last-12-months")).toBe(true);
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
  test("keeps valid period values", () => {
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
  test("falls back to default when search period is missing", () => {
    expect(getPeriodValue(parsePeriodSearch({}))).toBe(DEFAULT_PERIOD_VALUE);
  });

  test("returns provided value when valid", () => {
    expect(getPeriodValue(parsePeriodSearch({ period: "2026" }))).toBe("2026");
  });
});
