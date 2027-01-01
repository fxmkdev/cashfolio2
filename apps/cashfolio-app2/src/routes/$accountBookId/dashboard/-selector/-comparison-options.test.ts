import { expect, it } from "vitest";
import { baseOverview } from "../-page-view.story-fixtures";
import { olderBook } from "../-history/card.story-fixtures";
import { annualFixture } from "../-history/annual-history.test-support";
import { comparisonOptions } from "./-comparison-options";

it("prefers Previous Period for identical dates unless last year is active", () => {
  for (const report of [
    olderBook,
    {
      ...olderBook,
      selectedGranularity: "rolling" as const,
      periodDateRange: { from: "2025-04-01", to: "2026-03-31" },
    },
  ]) {
    expect(comparisonOptions(report, "off", true)).toMatchObject({
      showPrevious: true,
      showLastYear: false,
    });
    expect(comparisonOptions(report, "lastYear", true)).toMatchObject({
      mode: "lastYear",
      showPrevious: false,
      showLastYear: true,
    });
  }
  expect(comparisonOptions(baseOverview, "lastYear", true)).toMatchObject({
    showPrevious: true,
    showLastYear: true,
  });
});

it("keeps the same manual start, pausing for incompatible dates or units", () => {
  const saved = "months_2024-09-01_2024-09-30";
  for (const [to, end] of [
    ["2026-03-17", "2024-09-17"],
    ["2026-04-30", "2024-09-30"],
  ]) {
    const options = comparisonOptions(
      { ...baseOverview, periodDateRange: { from: to.slice(0, 8) + "01", to } },
      saved,
      true,
    );
    expect(options.mode).toBe(saved);
    expect(options.calendar?.resolve(saved)?.to).toBe(end);
  }
  expect(comparisonOptions(olderBook, saved, true).mode).toBe("off");
  expect(
    comparisonOptions(
      {
        ...baseOverview,
        periodDateRange: { from: "2024-09-01", to: "2024-09-30" },
      },
      saved,
      true,
    ).mode,
  ).toBe("off");
  expect(comparisonOptions(baseOverview, saved, true).mode).toBe(saved);
  expect(comparisonOptions(olderBook, "average", false).mode).toBe("off");
});

it("allows shorter offsets even when the previous three years are unavailable", () => {
  const { overview } = annualFixture(3, 3);
  const report = { ...overview, minBookingDate: "2021-05-01" };
  expect(
    comparisonOptions(report, "years_2022-01-01_2024-12-31", false),
  ).toMatchObject({
    mode: "years_2022-01-01_2024-12-31",
    visible: true,
    showPrevious: false,
    showLastYear: true,
  });
  expect(
    comparisonOptions(
      { ...report, minBookingDate: "2022-05-01" },
      "lastYear",
      false,
    ),
  ).toMatchObject({ mode: "off", visible: false });
});

it("pauses comparisons when there are no completed days", () => {
  const report = {
    ...baseOverview,
    periodDateRange: { from: "2026-03-01", to: "2026-02-28" },
  };
  expect(comparisonOptions(report, "previous", true)).toMatchObject({
    visible: false,
    mode: "off",
    allowAverage: false,
  });
});

it("pauses Previous Period until the book covers the matching closing date", () => {
  const report = {
    ...baseOverview,
    periodDateRange: { from: "2026-03-01", to: "2026-03-15" },
    selectedMonth: 2,
  };
  function options(minBookingDate: string) {
    return comparisonOptions({ ...report, minBookingDate }, "previous", true);
  }
  expect(options("2026-02-18")).toMatchObject({
    mode: "off",
    showPrevious: false,
    previous: undefined,
  });
  for (const opening of ["2026-02-10", "2026-02-15"]) {
    expect(options(opening)).toMatchObject({
      mode: "previous",
      showPrevious: true,
      balanceOnly: true,
      previous: { to: "2026-02-15" },
    });
  }
  expect(options("2026-02-01T00:00:00.000Z")).toMatchObject({
    mode: "previous",
    showPrevious: true,
    balanceOnly: false,
  });
});
