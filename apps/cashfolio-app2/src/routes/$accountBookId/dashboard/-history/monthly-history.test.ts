import { describe, expect, it } from "vitest";
import {
  matchesReportHistory,
  reportHasStarted,
  reportHistoryWindow,
  singleMonthHistoryRange,
} from "./monthly-history";

describe("singleMonthHistoryRange", () => {
  it.each([
    ["2026-02-28", "2020-01-01", "2025-03-01", 12, "2026-03"],
    ["2026-03-17", "2020-01-01", "2025-04-01", 12, undefined],
    ["2026-03-17", "2025-04-10", "2025-04-10", 12, undefined],
    ["2026-03-17", "2026-02-15", "2026-02-15", 2, undefined],
    ["2026-03-17", "2026-03-17", "2026-03-17", 1, undefined],
  ] as const)(
    "shows history through %s for a book opened %s",
    (to, minBookingDate, from, pageSize, before) => {
      const periodDateRange = singleMonthHistoryRange({
        periodDateRange: { from: to.slice(0, 7) + "-01", to },
        minBookingDate,
      });
      expect(periodDateRange).toEqual({ from, to });
      expect(
        reportHistoryWindow({ periodDateRange, currentMonthValue: "2026-03" }),
      ).toEqual({ pageSize, before });
    },
  );
});

describe("reportHistoryWindow", () => {
  it.each([
    ["2025-07-01", "2026-06-30", 12, "2026-07"],
    ["2026-03-15", "2026-06-30", 4, "2026-07"],
    ["2026-06-15", "2026-06-30", 1, "2026-07"],
    ["2024-01-01", "2024-12-31", 12, "2025-01"],
    ["2025-05-01", "2025-12-31", 8, "2026-01"],
    ["2026-01-01", "2026-09-15", 9, undefined],
    ["2026-05-01", "2026-09-15", 5, undefined],
    ["2026-09-01", "2026-09-01", 1, undefined],
    // On September 1, the report may end on August 31.
    ["2026-01-01", "2026-08-31", 8, "2026-09"],
  ] as const)("requests only %s through %s", (from, to, pageSize, before) => {
    expect(
      reportHistoryWindow({
        periodDateRange: {
          from: from + "T00:00:00.000Z",
          to: to + "T00:00:00.000Z",
        },
        currentMonthValue: "2026-09",
      }),
    ).toEqual({ pageSize, before });
  });
});

describe("matchesReportHistory", () => {
  const overview = {
    bookRevision: "rev",
    referenceCurrency: "CHF",
    periodDateRange: {
      from: "2024-02-01T00:00:00.000Z",
      to: "2024-03-12T00:00:00.000Z",
    },
    minBookingDate: "2024-02-14T00:00:00.000Z",
  };
  const feb = {
    periodValue: "2024-02",
    periodEndDate: "2024-02-29T00:00:00.000Z",
  };
  const mar = {
    periodValue: "2024-03",
    periodEndDate: overview.periodDateRange.to,
  };
  const batch = {
    revision: "rev",
    referenceCurrency: "CHF",
    points: [feb, mar],
  };
  it("accepts the same book snapshot, leap month and partial final month", () => {
    expect(matchesReportHistory(overview, batch)).toBe(true);
  });
  it.each([
    { revision: "changed" },
    { referenceCurrency: "EUR" },
    { points: [mar] },
    { points: [feb, feb] },
    { points: [{ ...feb, periodEndDate: "2024-02-28" }, mar] },
    { points: [feb, { ...mar, periodEndDate: "2024-03-13" }] },
    { points: [] },
  ])("rejects mismatched history %j", (change) => {
    expect(matchesReportHistory(overview, { ...batch, ...change })).toBe(false);
  });
  it("permits an empty year before the book started", () => {
    expect(
      matchesReportHistory(
        { ...overview, minBookingDate: "2025-01-01T00:00:00.000Z" },
        { ...batch, points: [] },
      ),
    ).toBe(true);
  });
  it("ignores the opening month's point until the cutoff reaches the book start", () => {
    const opening = {
      ...overview,
      periodDateRange: { from: "2024-03-01", to: mar.periodEndDate },
      minBookingDate: "2024-03-13",
    };
    const firstMonth = { ...batch, points: [mar] };
    expect(reportHasStarted(opening)).toBe(false);
    expect(matchesReportHistory(opening, firstMonth)).toBe(false);
    const firstDay = { ...opening, minBookingDate: "2024-03-12" };
    expect(reportHasStarted(firstDay)).toBe(true);
    expect(matchesReportHistory(firstDay, firstMonth)).toBe(true);
  });
});
