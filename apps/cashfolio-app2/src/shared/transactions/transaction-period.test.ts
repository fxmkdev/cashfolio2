import { describe, expect, test } from "vitest";
import { parseExplicitPeriodSelection } from "../reporting/period";
import {
  getBookingPeriodValue,
  getLatestBookingDate,
  resolveBookingPeriodRange,
} from "./transaction-period";

describe("Ledger and Transactions query bounds", () => {
  test.each([
    ["12m-2026-09", "2025-07-01", "2026-07-01"],
    ["12m-2026-07", "2025-07-01", "2026-07-01"],
    ["12m-2024-12", "2025-03-15", "2025-04-01"],
    ["2026-09", "2026-09-01", "2026-10-01"],
  ])("resolves %s before fetching bookings", (value, from, toExclusive) => {
    expect(
      resolveBookingPeriodRange(
        parseExplicitPeriodSelection(value)!,
        new Date("2025-03-15"),
        new Date("2026-07-01"),
      ),
    ).toEqual({ from: new Date(from), toExclusive: new Date(toExclusive) });
  });

  test("does not include the current month when the book just opened", () => {
    const range = resolveBookingPeriodRange(
      parseExplicitPeriodSelection("12m-2026-07")!,
      new Date("2026-07-08"),
      new Date("2026-07-15"),
    );
    expect(range.toExclusive).toEqual(new Date("2026-07-01"));
    expect(range.from >= range.toExclusive).toBe(true);
  });
});

describe("transaction period helpers", () => {
  test.each([
    ["2023-12-31", "2023-12"],
    ["2024-01-01", "5y-2025"],
    ["2024-02-29", "5y-2025"],
    ["2025-12-31", "5y-2025"],
    ["2026-01-01", "2026-01"],
  ])(
    "keeps the shortened pin only for included bookings on %s",
    (date, expected) => {
      expect(
        getBookingPeriodValue({
          currentPeriodValue: "5y-2025",
          date: new Date(date),
          periodBounds: {
            minBookingDate: "2023-07-15",
            currentDate: "2026-07-15",
          },
        }),
      ).toBe(expected);
    },
  );

  test("uses month periods by default", () => {
    expect(
      getBookingPeriodValue({
        date: new Date("2026-03-05T00:00:00.000Z"),
      }),
    ).toBe("2026-03");
  });

  test("preserves year granularity when the current period is a year", () => {
    expect(
      getBookingPeriodValue({
        date: new Date("2026-03-05T00:00:00.000Z"),
        currentPeriodValue: "2025",
      }),
    ).toBe("2026");
  });

  test.each([
    ["2025-07-01", "12m-2026-06"],
    ["2026-06-30", "12m-2026-06"],
    ["2026-07-01", "2026-07"],
  ])(
    "keeps a rolling filter only for an included booking on %s",
    (date, expected) => {
      expect(
        getBookingPeriodValue({
          date: new Date(date),
          currentPeriodValue: "12m-2026-06",
        }),
      ).toBe(expected);
    },
  );

  test("finds the latest valid booking date", () => {
    expect(
      getLatestBookingDate([
        { date: "2026-01-01T00:00:00.000Z" },
        { date: "invalid" },
        { date: "2026-04-01T00:00:00.000Z" },
      ])?.toISOString(),
    ).toBe("2026-04-01T00:00:00.000Z");
  });
});
