import { expect, test, vi } from "vitest";
import { getPeriodFilterControls } from "./period-filter-controls";

test.each([3, 5, 10] as const)(
  "offers moving and pinned %i-year ranges without changing calendar navigation",
  (span) => {
    const onPeriodChange = vi.fn();
    const options = {
      periodMode: "month" as const,
      selectedYear: 2026,
      selectedMonth: 5,
      selectedPeriodLabel: "June 2026",
      maxDate: new Date("2026-07-15"),
      minBookingDate: new Date("2023-07-15"),
      offerSpans: true,
      onPeriodChange,
    };
    const controls = getPeriodFilterControls(options);
    expect(controls.multiYear?.latest).toBe("2025-01-01");
    expect(controls.multiYear?.minYearPickerDate.getFullYear()).toBe(2024);
    expect(onPeriodChange).not.toHaveBeenCalled();
    controls.multiYear?.selectPreset(span);
    controls.onYearPickerChange("2024-01-01", "multi-year", span);
    controls.onPeriodStep(1);
    const empty = getPeriodFilterControls({
      ...options,
      minBookingDate: new Date("2025-01-02"),
    });
    expect(empty.multiYear?.noCompleteYears).toBe(true);
    empty.multiYear?.selectPreset(span);
    expect(onPeriodChange.mock.calls).toEqual([
      [`last-${span}-years`],
      [`${span}y-2024`],
      ["2026-07"],
    ]);
  },
);

test("previews the latest completed month across New Year and only commits a fixed end month", () => {
  const onPeriodChange = vi.fn();
  const bookStart = new Date("2023-07-01");
  const currentDate = new Date("2026-01-01");
  const controls = getPeriodFilterControls({
    periodMode: "year",
    selectedYear: 2024,
    selectedMonth: null,
    selectedPeriodLabel: "2024",
    minBookingDate: bookStart,
    maxDate: currentDate,
    rollingBounds: { bookStart, currentDate },
    onPeriodChange,
  });

  expect(controls.rolling).toMatchObject({
    value: null,
    defaultValue: "2025-12-01",
    noClosedMonths: false,
  });
  expect(controls.monthPickerDefaultValue).toBe("2024-12-01");
  expect(controls.selectedMonthValue).toBeNull();
  expect(onPeriodChange).not.toHaveBeenCalled();
  controls.onMonthPickerChange("2025-12-01", "rolling");
  expect(onPeriodChange.mock.calls).toEqual([["12m-2025-12"]]);
});

test("keeps calendar modes available when a January book has no closed months", () => {
  const bookStart = new Date("2026-01-05");
  const currentDate = new Date("2026-01-15");
  const controls = getPeriodFilterControls({
    periodMode: "rolling",
    selectedYear: 2025,
    selectedMonth: 11,
    selectedPeriodLabel: "12 Months",
    minBookingDate: bookStart,
    maxDate: currentDate,
    rollingBounds: { bookStart, currentDate },
    onPeriodChange: vi.fn(),
  });

  expect(controls.rolling?.noClosedMonths).toBe(true);
  expect(controls.yearPickerDefaultValue).toBe("2026-01-01");
  expect(controls.monthPickerDefaultValue).toBe("2026-01-01");
  expect(controls.canGoToPreviousPeriod).toBe(false);
  expect(controls.canGoToNextPeriod).toBe(false);
});

test("preserves a linked multi-year span until a single calendar year is chosen", () => {
  const onPeriodChange = vi.fn();
  const controls = getPeriodFilterControls({
    periodMode: "multi-year",
    requestedYears: 5,
    selectedYear: 2025,
    selectedMonth: null,
    selectedPeriodLabel: "2021–2025",
    minBookingDate: new Date("2017-01-08"),
    maxDate: new Date("2026-05-01"),
    onPeriodChange,
  });
  expect(controls.multiYear?.minYearPickerDate.getFullYear()).toBe(2018);
  expect(controls.multiYear?.maxYearPickerDate.getFullYear()).toBe(2025);
  expect(controls.maxYearPickerDate.getFullYear()).toBe(2026);
  controls.onPeriodStep(-1);
  controls.onYearPickerChange("2023-01-01", "multi-year");
  controls.onYearPickerChange("2026-01-01", "year");
  expect(onPeriodChange.mock.calls).toEqual([
    ["5y-2024"],
    ["5y-2023"],
    ["2026"],
  ]);
});

test.each(["year", "multi-year"] as const)(
  "opens Month at the book start when the applied %s ends before it",
  (periodMode) => {
    const onPeriodChange = vi.fn();
    const selectedPeriodLabel =
      periodMode === "year" ? "2025" : "No complete years yet";
    const controls = getPeriodFilterControls({
      periodMode,
      requestedYears: periodMode === "multi-year" ? 5 : undefined,
      selectedYear: 2025,
      selectedMonth: null,
      selectedPeriodLabel,
      minBookingDate: new Date("2026-03-11"),
      maxDate: new Date("2026-07-15"),
      onPeriodChange,
    });

    expect(controls.monthPickerDefaultValue).toBe("2026-03-01");
    expect(controls.selectedMonthValue).toBeNull();
    expect(controls.selectedPeriodLabel).toBe(selectedPeriodLabel);
    expect(controls.canGoToNextPeriod).toBe(periodMode === "year");
    if (periodMode === "year") {
      expect(controls.selectedYearValue).toBe("2025-01-01");
    } else {
      expect(controls.multiYear?.selectedYearValue).toBe("2025-01-01");
      expect(controls.multiYear?.maxYearPickerDate.getFullYear()).toBe(2025);
    }
    expect(onPeriodChange).not.toHaveBeenCalled();
  },
);
