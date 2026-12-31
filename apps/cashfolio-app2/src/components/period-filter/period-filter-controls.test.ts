import { parseExplicitPeriodSelection } from "@/shared/reporting/period";
import { resolveBookingPeriodRange } from "@/shared/transactions/transaction-period";
import { expect, test, vi } from "vitest";
import { Temporal } from "@/shared/temporal";
import { selectedUnits } from "@/shared/reporting/period-selector-model";
import { getPeriodFilterControls } from "./period-filter-controls";

function controls(
  options: Partial<Parameters<typeof getPeriodFilterControls>[0]> = {},
) {
  const onPeriodChange = vi.fn();
  return {
    ...getPeriodFilterControls({
      periodMode: "rolling",
      selectedYear: 2026,
      selectedMonth: 5,
      selectedPeriodLabel: "Jul 2025 – Jun 2026",
      minBookingDate: new Date("2010-03-15"),
      maxDate: new Date("2026-07-15"),
      report: true,
      onPeriodChange,
      ...options,
    }),
    onPeriodChange,
  };
}

test("Last 12 Months and free selection navigate by 12 whole months", () => {
  const { picker, onPeriodStep, onPeriodChange } = controls();
  expect(picker.picks.lastTwelve).toMatchObject({
    value: "12m-2026-06",
    selected: true,
  });
  const day = Temporal.PlainDate.from;
  expect(
    picker.value(selectedUnits("months", day("2026-06-01"), day("2025-07-01"))),
  ).toBe("12m-2026-06");
  expect(picker.next).toBeNull();
  onPeriodStep(1);
  onPeriodStep(-1);
  expect(onPeriodChange.mock.calls).toEqual([["12m-2025-06"]]);
  const prior = controls({ selectedYear: 2025 }).picker;
  expect(prior.previous?.value).toBe("12m-2024-06");
  expect(prior.next?.value).toBe("12m-2026-06");
});
test.each([3, 5, 10] as const)(
  "only offers a full %i-year step",
  (requestedYears) => {
    const { picker } = controls({
      periodMode: "multi-year",
      selectedYear: 2025,
      selectedMonth: null,
      requestedYears,
    });
    expect(
      picker.picks.spans.find((s) => s.n === requestedYears)?.choice?.value,
    ).toBe("last-" + requestedYears + "-years");
    expect(picker.next).toBeNull();
    expect(picker.previous?.value).toBe(
      requestedYears === 10
        ? undefined
        : requestedYears + "y-" + (2025 - requestedYears),
    );
  },
);
test("an older shortened link shows actual years and no duplicate shortcuts", () => {
  const { picker } = controls({
    periodMode: "multi-year",
    selectedYear: 2025,
    selectedMonth: null,
    requestedYears: 5,
    minBookingDate: new Date("2023-07-15"),
  });
  expect(picker.active?.from.toString()).toBe("2024-01-01");
  expect(picker.picks.spans.every((s) => !s.choice)).toBe(true);
  expect(picker.picks.complete?.value).toBe("all-complete-years");
  expect(picker.previous).toBeNull();
});
test("uses the same duration across leap February and partial current months", () => {
  const { picker } = controls({
    periodMode: "multi-year",
    range: "months_2024-03-01_2024-05-31",
  });
  expect(picker.previous?.value).toBe("months_2023-12-01_2024-02-29");
  expect(picker.next?.value).toBe("months_2024-06-01_2024-08-31");
  const partial = controls({
    periodMode: "multi-year",
    range: "months_2026-05-01_2026-07-14",
  }).picker;
  expect(partial.previous?.value).toBe("months_2026-02-01_2026-04-30");
  expect(partial.next).toBeNull();
});
test("a partial month and a scheduled booking have different cutoffs", () => {
  expect(controls().picker.picks.currentMonth?.selection.to.toString()).toBe(
    "2026-07-14",
  );
  expect(
    controls({
      report: false,
    }).picker.picks.currentMonth?.selection.to.toString(),
  ).toBe("2026-07-31");
});
test("no completed months still allows the opening month", () => {
  const { picker } = controls({ minBookingDate: new Date("2026-07-05") });
  expect(picker.picks.lastMonth).toBeNull();
  expect(picker.picks.lastTwelve).toBeNull();
  expect(picker.picks.currentMonth?.selection.from.toString()).toBe(
    "2026-07-05",
  );
  expect(picker.previous).toBeNull();
  expect(picker.next).toBeNull();
});

test("a ledger can span the first booking but cannot select a range entirely before it", () => {
  const { picker } = controls({
    report: false,
    minBookingDate: new Date("2026-07-08"),
    bookStart: new Date("2018-01-01"),
  });
  expect(picker.picks.lastMonth).toBeNull();
  expect(picker.picks.lastTwelve).toBeNull();
  expect(picker.picks.complete).toBeNull();
  expect(picker.picks.currentYear?.selection.from.toString()).toBe(
    "2026-01-01",
  );
  const start = Temporal.PlainDate.from("2026-05-01");
  expect(picker.canApply(selectedUnits("months", start))).toBe(false);
  expect(
    picker.canApply(
      selectedUnits("months", start, Temporal.PlainDate.from("2026-07-01")),
    ),
  ).toBe(true);
});

test.each([
  ["months", "lastMonth", "2026-04-01"],
  ["years", "currentYear", "2027-01-01"],
] as const)(
  "pins the actual booking start for opening %s",
  (unit, pick, exclusive) => {
    const opening = new Date("2026-03-15");
    const today = new Date("2026-04-15");
    const { picker } = controls({
      report: false,
      minBookingDate: opening,
      maxDate: today,
    });
    const value = picker.value(
      selectedUnits(unit, Temporal.PlainDate.from("2026-03-01")),
    );
    expect(picker.picks[pick]?.value).toBe(value);
    expect(picker.picks[pick]?.selection.from.toString()).toBe("2026-03-15");
    expect(
      resolveBookingPeriodRange(
        parseExplicitPeriodSelection(value)!,
        opening,
        today,
      ),
    ).toEqual({ from: opening, toExclusive: new Date(exclusive) });
  },
);

test("retains one shortcut for the same dates, preferring the active period", () => {
  const minBookingDate = new Date("2025-01-01");
  const { picks } = controls({ minBookingDate }).picker;
  expect(picks.lastYear?.value).toBe("last-year");
  expect(picks.complete).toBeNull();
  const active = controls({
    minBookingDate,
    periodMode: "multi-year",
    lifetime: "all-complete-years",
  }).picker.picks;
  expect(active.complete?.selected).toBe(true);
  expect(active.lastYear).toBeNull();
  const short = controls({ minBookingDate: new Date("2026-07-05") }).picker
    .picks;
  expect(short.currentMonth).toBeTruthy();
  expect(short.currentYear).toBeNull();
  expect(short.all).toBeNull();
});
