import { expect, test } from "vitest";

import { clampLedgerExplicitPeriodToBounds } from "./explicit-period-bounds";
import { parseLedgerExplicitPeriod } from "./page-types";

test.each([
  ["2026-01", "2026-01"],
  ["2026", "2026"],
  ["2025-12", "2026-01"],
  ["2020-12", "2026-01"],
  ["2025", "2026"],
  ["2027-01", "2026-10"],
  ["2030-01", "2026-10"],
  ["2027", "2026"],
])("clamps explicit period %s to book bounds (%s)", (period, expected) => {
  expect(
    clampLedgerExplicitPeriodToBounds({
      selectedPeriod: parseLedgerExplicitPeriod(period)!,
      minBookingDate: new Date("2026-01-08T00:00:00Z"),
      maxDate: new Date("2026-10-10T00:00:00Z"),
    }),
  ).toBe(expected);
});

test.each(["2026", "2026-01"])(
  "uses current period bounds when the book has no minimum (%s)",
  (period) => {
    expect(
      clampLedgerExplicitPeriodToBounds({
        selectedPeriod: parseLedgerExplicitPeriod(period)!,
        minBookingDate: null,
        maxDate: new Date("2026-10-10T00:00:00Z"),
      }),
    ).toBe(period === "2026" ? "2026" : "2026-10");
  },
);
