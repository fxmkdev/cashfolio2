import { describe, expect, test } from "vitest";
import {
  formatMonthPeriodLabel,
  getSelectedExplicitPeriodValue,
  formatExplicitPeriodSelectionLabel,
  normalizeExplicitPeriodValue,
  getExplicitPeriodDateRange,
  parseExplicitPeriodSelection,
} from "./period";

describe("fixed spans", () => {
  test.each([3, 5, 10] as const)(
    "pins %i years without treating a null month as Year",
    (requestedYears) => {
      const args = {
        selectedGranularity: "multi-year" as const,
        selectedYear: 2025,
        selectedMonth: null,
        multiYear: { requestedYears, yearCount: 2, monthCount: 24 },
      };
      const value = getSelectedExplicitPeriodValue(args);
      expect(value).toBe(`${requestedYears}y-2025`);
      expect(parseExplicitPeriodSelection(value)).toEqual({
        value,
        granularity: "multi-year",
        year: 2025,
        month: null,
        requestedYears,
      });
      const pinned = parseExplicitPeriodSelection(value)!;
      const start = new Date("2023-07-15");
      const today = new Date("2027-01-01");
      expect(getExplicitPeriodDateRange(pinned, start, today)).toEqual({
        from: new Date("2024-01-01"),
        toExclusive: new Date("2026-01-01"),
      });
      expect(
        formatExplicitPeriodSelectionLabel(pinned, "en-US", start, today),
      ).toBe("2024–2025");
      expect(
        normalizeExplicitPeriodValue(`last-${requestedYears}-years`),
      ).toBeUndefined();
    },
  );
});

describe("Temporal period boundaries", () => {
  test.each([
    [
      "months_2026-02-01_2026-02-17",
      "2026-02-01T00:00:00.000Z",
      "2026-02-18T00:00:00.000Z",
    ],
    [
      "years_2024-01-01_2024-02-28",
      "2024-01-01T00:00:00.000Z",
      "2024-02-29T00:00:00.000Z",
    ],
    ["2024-02", "2024-02-01T00:00:00.000Z", "2024-03-01T00:00:00.000Z"],
    ["2026-12", "2026-12-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"],
    ["2026", "2026-01-01T00:00:00.000Z", "2027-01-01T00:00:00.000Z"],
  ])(
    "keeps %s ranges inclusive/exclusive at UTC midnight",
    (value, from, to) => {
      const selection = parseExplicitPeriodSelection(value)!;
      const range = getExplicitPeriodDateRange(selection);
      expect(range.from.toISOString()).toBe(from);
      expect(range.toExclusive.toISOString()).toBe(to);
    },
  );

  test("retains zero-based month interfaces and localized labels", () => {
    expect(parseExplicitPeriodSelection("2026-12")?.month).toBe(11);
    expect(formatMonthPeriodLabel(2026, 11, "en-US")).toBe("December 2026");
    expect(formatMonthPeriodLabel(2026, 11, "de-CH")).toBe("Dezember 2026");
  });
});
describe("12 Months navigation", () => {
  test("pins drill-downs and clips their range to the same book start", () => {
    const value = getSelectedExplicitPeriodValue({
      selectedGranularity: "rolling",
      selectedYear: 2026,
      selectedMonth: 5,
    });
    expect(value).toBe("12m-2026-06");
    const selection = parseExplicitPeriodSelection(value)!;
    const start = new Date("2026-03-15");
    expect(getExplicitPeriodDateRange(selection, start)).toEqual({
      from: start,
      toExclusive: new Date("2026-07-01"),
    });
    expect(
      formatExplicitPeriodSelectionLabel(selection, "en-US", start),
    ).toMatch(/Mar 15.*Jun 30, 2026/);
    expect(formatExplicitPeriodSelectionLabel(selection, "en-US")).toBe(
      "Jul 2025 – Jun 2026",
    );
    expect(normalizeExplicitPeriodValue("last-12-months")).toBeUndefined();
    expect(normalizeExplicitPeriodValue("12m-2026-13")).toBeUndefined();
  });

  test.each([
    ["month", "2026-06"],
    ["year", "2026"],
  ] as const)("preserves %s links", (selectedGranularity, value) => {
    expect(
      getSelectedExplicitPeriodValue({
        selectedGranularity,
        selectedYear: 2026,
        selectedMonth: selectedGranularity === "month" ? 5 : null,
      }),
    ).toBe(value);
  });
});
