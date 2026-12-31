import { expect, it } from "vitest";
import { Temporal } from "../temporal";
import {
  comparisonCalendar,
  comparisonLedgerPeriod,
  isChosenComparison,
} from "./comparison-calendar";
import { comparisonPeriods } from "./comparison-periods";

const opening = "2000-01-01";
const quarter = {
  from: "2026-01-01",
  unit: "months",
  requestedYears: undefined,
} as const;
it("matches elapsed dates across the same number of months, including overlaps", () => {
  const calendar = comparisonCalendar(
    "2026-03-17",
    "multi-year",
    opening,
    quarter,
  )!;
  expect(calendar.resolve("previous")).toEqual({
    from: "2025-10-01",
    to: "2025-12-17",
    periodValue: "months_2025-10-01_2025-12-17",
  });
  expect(calendar.resolve("lastYear")?.periodValue).toBe(
    "months_2025-01-01_2025-03-17",
  );
  const fixed = calendar.manual(Temporal.PlainDate.from("2025-12-01"));
  expect(fixed).toBe("months_2025-12-01_2026-02-28");
  expect(calendar.resolve(fixed)?.periodValue).toBe(
    "months_2025-12-01_2026-02-17",
  );
  expect(
    comparisonCalendar("2026-03-30", "multi-year", opening, quarter)?.resolve(
      fixed,
    )?.to,
  ).toBe("2026-02-28");
  expect(calendar.resolve("months_2026-01-01_2026-03-31")).toBeUndefined();
  expect(calendar.resolve("months_2025-11-01_2025-12-31")).toBeUndefined();
  expect(calendar.resolve("years_2022-01-01_2024-12-31")).toBeUndefined();
});

it("permits a covered overlap when the book is too short for either shortcut", () => {
  const calendar = comparisonCalendar(
    "2026-03-31",
    "multi-year",
    "2025-11-04",
    quarter,
  )!;
  expect(calendar.min.toString()).toBe("2025-12-01");
  expect(calendar.resolve("previous")).toBeUndefined();
  expect(calendar.resolve("lastYear")).toBeUndefined();
  expect(calendar.resolve("months_2025-11-01_2026-01-31")).toBeUndefined();
  expect(calendar.resolve(calendar.manual(calendar.max))?.to).toBe(
    "2026-02-28",
  );
  expect(
    comparisonCalendar("2026-03-17", "multi-year", "2025-12-02", quarter),
  ).toBeUndefined();
  expect(
    comparisonCalendar("2026-03-17", "multi-year", opening),
  ).toBeUndefined();
  expect(
    comparisonCalendar("2026-03-17", "multi-year", opening, {
      ...quarter,
      from: "2026-01-10",
    }),
  ).toBeUndefined();
});

it.each([
  ["month", "2025-02-28", "2024-02-29", "2024-02"],
  ["month", "2026-02-17", "2025-02-17", "months_2025-02-01_2025-02-17"],
  ["year", "2025-02-28", "2024-02-28", "years_2024-01-01_2024-02-28"],
  ["year", "2024-02-29", "2023-02-28", "years_2023-01-01_2023-02-28"],
  ["year", "2025-12-31", "2024-12-31", "2024"],
  ["rolling", "2025-02-28", "2024-02-29", "12m-2024-02"],
] as const)(
  "preserves calendar cutoffs and exact ledger dates for %s ending %s",
  (unit, end, to, pin) => {
    const [period] = comparisonPeriods(
      end,
      unit,
      opening,
      1,
      undefined,
      "lastYear",
    );
    expect(period.to).toBe(to);
    expect(comparisonLedgerPeriod(period)).toBe(pin);
  },
);

it.each([3, 5, 10] as const)(
  "keeps %i complete years when the comparison overlaps",
  (requestedYears) => {
    const range = {
      from: String(2026 - requestedYears) + "-01-01",
      unit: "years" as const,
      requestedYears,
    };
    const calendar = comparisonCalendar(
      "2025-12-31",
      "multi-year",
      opening,
      range,
    )!;
    expect(calendar.resolve("lastYear")?.periodValue).toBe(
      requestedYears + "y-2024",
    );
    expect(calendar.resolve("previous")?.periodValue).toBe(
      requestedYears + "y-" + (2025 - requestedYears),
    );
    expect(calendar.resolve(calendar.manual(calendar.max))?.periodValue).toBe(
      requestedYears + "y-2024",
    );
  },
);

it("matches partial closing years and rejects malformed preferences", () => {
  const calendar = comparisonCalendar("2024-02-29", "multi-year", opening, {
    from: "2022-01-01",
    unit: "years",
    requestedYears: undefined,
  })!;
  expect(calendar.resolve("years_2019-01-01_2021-12-31")?.periodValue).toBe(
    "years_2019-01-01_2021-02-28",
  );
  for (const mode of [
    null,
    {},
    "previous",
    "months_2025-02-01_2025-02-27",
    "years_2021-03-01_2022-12-31",
    "months_2025-02-01_2025-02-29",
  ])
    expect(isChosenComparison(mode)).toBe(false);
});
