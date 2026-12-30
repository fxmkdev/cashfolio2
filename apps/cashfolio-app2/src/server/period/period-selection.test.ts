import { describe, expect, test } from "vitest";
import {
  getPeriodEndExclusive,
  resolvePeriodSelection,
} from "./period-selection";

describe("resolvePeriodSelection (module extraction)", () => {
  test("clamps explicit future month to current month", () => {
    const selection = resolvePeriodSelection({
      periodValue: "2030-12",
      now: new Date("2026-04-15T12:00:00.000Z"),
      firstBookingDate: new Date("2024-01-01T00:00:00.000Z"),
    });

    expect(selection.periodValue).toBe("2026-04");
    expect(selection.from.toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(selection.to.toISOString()).toBe("2026-04-14T00:00:00.000Z");
  });

  test("formats month labels with the selected locale", () => {
    expect(
      resolvePeriodSelection({
        periodValue: "2026-05",
        now: new Date("2026-06-15T12:00:00.000Z"),
        locale: "en-US",
      }).label,
    ).toBe("May 2026");
    expect(
      resolvePeriodSelection({
        periodValue: "2026-05",
        now: new Date("2026-06-15T12:00:00.000Z"),
        locale: "de-CH",
      }).label,
    ).toBe("Mai 2026");
    expect(
      resolvePeriodSelection({
        periodValue: "2026-05",
        now: new Date("2026-06-15T12:00:00.000Z"),
        locale: "fr-FR",
      }).label,
    ).toBe("mai 2026");
  });
});

describe("rolling report", () => {
  const now = new Date("2026-07-15T10:00:00Z");
  const periodValue = "12m-2026-06";

  test.each([
    ["2023-02-01", "2025-07-01", "Jul 2025 – Jun 2026"],
    ["2026-03-01", "2026-03-01", "Mar 2026 – Jun 2026"],
    ["2026-06-01", "2026-06-01", "Jun 2026"],
  ])(
    "ends at the last closed month for a book starting %s",
    (start, from, label) => {
      expect(
        resolvePeriodSelection({
          periodValue,
          now,
          firstBookingDate: new Date(start),
        }),
      ).toMatchObject({
        periodValue,
        granularity: "rolling",
        year: 2026,
        month: 5,
        from: new Date(from),
        to: new Date("2026-06-30"),
        label,
      });
    },
  );

  test("excludes the opening booking and shows the actual first day", () => {
    const selection = resolvePeriodSelection({
      periodValue,
      now,
      firstBookingDate: new Date("2026-03-15"),
    });
    expect(selection.from).toEqual(new Date("2026-03-15"));
    expect(selection.label).toMatch(/Mar 15.*Jun 30, 2026/);
  });

  test("has no reportable days until the book's first month closes", () => {
    const firstBookingDate = new Date("2026-07-15");
    const selection = resolvePeriodSelection({
      periodValue,
      now,
      firstBookingDate,
    });
    expect(selection.to < firstBookingDate).toBe(true);
    expect(
      resolvePeriodSelection({
        periodValue,
        now: new Date("2026-08-01"),
        firstBookingDate,
      }),
    ).toMatchObject({
      from: firstBookingDate,
      to: new Date("2026-07-31"),
    });
  });

  test("clamps a future end month to December on January 1 UTC", () => {
    expect(
      resolvePeriodSelection({ periodValue, now: new Date("2026-01-01") }),
    ).toMatchObject({
      from: new Date("2025-01-01"),
      to: new Date("2025-12-31"),
      year: 2025,
      month: 11,
    });
  });

  test("anchors a historical range to leap February and localizes both endpoints", () => {
    expect(
      resolvePeriodSelection({
        periodValue: "12m-2024-02",
        now,
        locale: "de-CH",
      }),
    ).toMatchObject({
      periodValue: "12m-2024-02",
      periodSpecifier: "rolling",
      from: new Date("2023-03-01"),
      to: new Date("2024-02-29"),
      label: expect.stringMatching(/Mär.*2023.*Feb.*2024/),
    });
  });

  test.each([
    ["12m-2023-04", "12m-2026-03"],
    ["12m-2026-07", "12m-2026-06"],
    ["12m-2027-01", "12m-2026-06"],
  ])("clamps %s to eligible ending months", (requested, expected) => {
    expect(
      resolvePeriodSelection({
        periodValue: requested,
        now,
        firstBookingDate: new Date("2026-03-15"),
      }).periodValue,
    ).toBe(expected);
  });
});

describe("getPeriodEndExclusive (module extraction)", () => {
  test("returns the next UTC day start", () => {
    const result = getPeriodEndExclusive(new Date("2026-02-28T13:45:00.000Z"));

    expect(result.toISOString()).toBe("2026-03-01T00:00:00.000Z");
  });
});
