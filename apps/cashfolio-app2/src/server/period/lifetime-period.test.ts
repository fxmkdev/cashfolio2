import { expect, it } from "vitest";
import {
  parseExplicitPeriodSelection,
  normalizePeriodValue,
} from "../../shared/reporting/period";
import { periodDisplayUnits } from "../../shared/reporting/period-display";
import {
  getBookingPeriodValue,
  resolveBookingPeriodRange,
} from "../../shared/transactions/transaction-period";
import { resolveSelections } from "./base-data/period-base-data-selections";
import { validateHistoryInput } from "./history/period-history-input";

const resolve = (period: string, start = "2012-07-15", now = "2026-07-15") =>
  resolveSelections([period], new Date(start), undefined, new Date(now))[0];

it.each(["all-time", "all-complete-years"])(
  "round trips %s from the earliest supported opening",
  (kind) => {
    const period = resolve(kind, "0100-01-01", "1000-01-01");
    const pin = kind + "_0100-01-01_0999-12-31";
    expect(period.multiYear).toMatchObject({ lifetime: kind, pin });
    const selection = parseExplicitPeriodSelection(pin)!;
    expect(
      resolveBookingPeriodRange(
        selection,
        new Date("0100-01-01"),
        new Date("2026-01-01"),
      ),
    ).toEqual({
      from: new Date("0100-01-01"),
      toExclusive: new Date("1000-01-01"),
    });
    expect(
      parseExplicitPeriodSelection(pin.replace("0100", "0099")),
    ).toBeNull();
  },
);

it.each([
  ["all-time", "2012-07-15", "2026-07-15", 15, 0, "total"],
  ["all-complete-years", "2013-01-01", "2026-01-01", 13, 156, "annualAverage"],
] as const)(
  "uses the book opening and UTC cutoff for %s",
  (kind, start, end, yearCount, monthCount, defaultUnit) => {
    const range = resolve(kind);
    expect(range.from).toEqual(new Date(start));
    expect(range.queryEndExclusive).toEqual(new Date(end));
    expect(range.initialHoldingDate).toEqual(
      new Date(kind === "all-time" ? "2012-07-14" : "2012-12-31"),
    );
    const coverage = range.multiYear!;
    expect(coverage).toMatchObject({ lifetime: kind, yearCount, monthCount });
    expect(periodDisplayUnits(coverage)).toEqual({
      defaultUnit,
      units: monthCount
        ? ["total", "annualAverage", "monthlyAverage"]
        : ["total"],
    });
    if (!coverage.lifetime) throw new Error("Missing lifetime pin");
    const pin = parseExplicitPeriodSelection(coverage.pin)!;
    const periodBounds = {
      minBookingDate: "2012-07-15",
      currentDate: "2027-01-01",
    };
    expect(
      resolveBookingPeriodRange(
        pin,
        new Date(periodBounds.minBookingDate),
        new Date(periodBounds.currentDate),
      ),
    ).toEqual({ from: range.from, toExclusive: range.queryEndExclusive });
    const booking = (date: Date) =>
      getBookingPeriodValue({
        date,
        currentPeriodValue: coverage.pin,
        periodBounds,
      });
    expect(booking(range.from)).toBe(coverage.pin);
    expect(booking(range.to)).toBe(coverage.pin);
    expect(booking(range.queryEndExclusive)).toBe(end.slice(0, 7));
  },
);

it.each(["all-time", "all-complete-years"])(
  "returns an empty interval on opening day for %s",
  (kind) => {
    const range = resolve(kind, "2026-07-15");
    expect(range.from).toEqual(range.queryEndExclusive);
    expect(range.isBeforeAccountBookStart).toBe(true);
    expect(range.multiYear?.yearCount).toBe(0);
  },
);

it("uses UTC across local year boundaries, includes leap day and counts only whole units", () => {
  const opening = "2024-01-01";
  const justBefore = "2026-01-01T00:59:59+01:00";
  const midnight = "2025-12-31T19:00:00-05:00";
  const units = (start: string, now: string) =>
    periodDisplayUnits(resolve("all-time", start, now).multiYear);
  expect(
    resolve("all-complete-years", opening, justBefore).multiYear?.yearCount,
  ).toBe(1);
  expect(
    resolve("all-complete-years", opening, midnight).multiYear?.yearCount,
  ).toBe(2);
  expect(
    resolve("all-complete-years", "2024-01-02", midnight).multiYear?.yearCount,
  ).toBe(1);
  expect(units(opening, midnight)).toEqual({
    defaultUnit: "total",
    units: ["total", "annualAverage", "monthlyAverage"],
  });
  expect(units(opening, "2024-02-01").units).toEqual(["total"]);
  expect(units(opening, "2024-03-01").units).toEqual([
    "total",
    "monthlyAverage",
  ]);
  expect(resolve("all-time", opening, "2024-03-01").to).toEqual(
    new Date("2024-02-29"),
  );
  expect(units("2024-01-02", midnight).units).toEqual(["total"]);
  expect(units(opening, justBefore).units).toEqual(["total"]);
});

it.each([
  "all-time_2012-02-30_2026-07-14",
  "all-time_2026-07-15_2026-07-14",
  "all-complete-years_2012-07-15_2025-12-31",
  "all-time_2012-07-15_2026-07-14_extra",
  "all-complete-years_2013-01-01_2025-12-30",
])("rejects invalid pin %s", (pin) => {
  expect(parseExplicitPeriodSelection(pin)).toBeNull();
  expect(normalizePeriodValue(pin)).toBe("last-month");
  expect(() =>
    validateHistoryInput({
      accountBookId: "book",
      annualReport: true,
      granularity: "year",
      before: "2026",
      overviewRevision: "rev",
      lifetimePeriod: pin,
    }),
  ).toThrow("Invalid lifetime");
});

it("rejects pins outside book or UTC bounds before querying postings", () => {
  for (const pin of [
    "all-time_2012-07-14_2025-12-31",
    "all-time_2012-07-15_2026-07-15",
    "all-complete-years_2013-01-01_2026-12-31",
  ])
    expect(() => resolve(pin)).toThrow("outside book bounds");
});
