import { createAppI18n } from "@/i18n";
import { I18nextProvider } from "react-i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test, vi } from "vitest";
import { useExplicitPeriodFilter } from "./use-explicit-period-filter";
import { parseLedgerExplicitPeriod } from "@/routes/$accountBookId/$accountId/-ledger/page-types";
import { clampLedgerExplicitPeriodToBounds } from "@/routes/$accountBookId/$accountId/-ledger/explicit-period-bounds";
import { parseTransactionsExplicitPeriod } from "@/routes/$accountBookId/transactions/-page-types";
import { clampTransactionsExplicitPeriodToBounds } from "@/routes/$accountBookId/transactions/-explicit-period-bounds";

function renderFilter(
  overrides: Partial<Parameters<typeof useExplicitPeriodFilter>[0]> = {},
) {
  let result!: ReturnType<typeof useExplicitPeriodFilter>;
  const onPeriodChange = vi.fn();
  function Harness() {
    result = useExplicitPeriodFilter({
      available: true,
      period: "2026-05",
      locale: "en-CH",
      parsePeriod: parseLedgerExplicitPeriod,
      clampPeriod: clampLedgerExplicitPeriodToBounds,
      clampMinDate: new Date("2026-01-08T00:00:00Z"),
      navigationMinDate: new Date("2026-03-10T00:00:00Z"),
      maxDate: new Date("2026-10-10T00:00:00Z"),
      allowClear: true,
      onPeriodChange,
      ...overrides,
    });
    return null;
  }
  renderToStaticMarkup(
    <I18nextProvider i18n={createAppI18n("en")}>
      {createElement(Harness)}
    </I18nextProvider>,
  );
  return { ...result, onPeriodChange };
}

describe("explicit period filter configuration and actions", () => {
  test("keeps an empty ledger period selected below its picker minimum", () => {
    const filter = renderFilter({ period: "2026-01" });
    expect(filter.selectedPeriod?.value).toBe("2026-01");
    expect(filter.controls.selectedMonthValue).toBe("2026-01-01");
    expect(filter.controls.monthPickerDefaultValue).toBe("2026-03-01");
    expect(filter.controls.minMonthPickerDate.getMonth()).toBe(2);
    expect(filter.controls.canGoToPreviousPeriod).toBe(false);
    filter.controls.onPeriodStep(1);
    expect(filter.onPeriodChange.mock.calls).toEqual([["2026-03"]]);
  });

  test("uses Transactions' implicit default without offering clear", () => {
    const filter = renderFilter({
      period: undefined,
      defaultPeriod: "2026-10",
      parsePeriod: parseTransactionsExplicitPeriod,
      clampPeriod: clampTransactionsExplicitPeriodToBounds,
      allowClear: false,
    });
    expect(filter.hasPeriodFilter).toBe(true);
    expect(filter.controls.selectedPeriodLabel).toBe("October 2026");
    expect(filter.controls.canGoToNextPeriod).toBe(false);
    expect(filter.controls.onClearFilter).toBeUndefined();
    expect(filter.onPeriodChange).not.toHaveBeenCalled();
    filter.controls.onPeriodStep(1);
    expect(filter.onPeriodChange).not.toHaveBeenCalled();
  });

  test("unfiltered and unavailable ledgers have no selected period or step navigation", () => {
    for (const options of [{ period: undefined }, { available: false }]) {
      const filter = renderFilter(options);
      expect(filter.hasPeriodFilter).toBe(false);
      expect(filter.controls.selectedPeriodLabel).toBe("All Periods");
      expect(filter.controls.selectedMonthValue).toBeNull();
      expect(filter.controls.canGoToPreviousPeriod).toBe(false);
      expect(filter.controls.canGoToNextPeriod).toBe(false);
      expect(filter.controls.clearFilterDisabled).toBe(true);
      filter.controls.onPeriodStep(-1);
      expect(filter.onPeriodChange).not.toHaveBeenCalled();
    }
  });

  test("uses calendar bounds when leaving a rolling period and keeps its arrows independent", () => {
    const filter = renderFilter({
      period: "12m-2026-05",
      currentDate: new Date("2026-08-01"),
    });
    expect(filter.controls.rolling?.minDate.getMonth()).toBe(0);
    expect(filter.controls.rolling?.maxDate.getMonth()).toBe(6);
    expect(filter.controls.minMonthPickerDate.getMonth()).toBe(2);
    expect(filter.controls.maxMonthPickerDate.getMonth()).toBe(9);
    filter.controls.onPeriodStep(1);
    filter.controls.onMonthPickerChange("2026-05-01", "month");
    expect(filter.onPeriodChange.mock.calls).toEqual([
      ["12m-2026-06"],
      ["2026-05"],
    ]);
  });

  test("commits valid picker values, clears, and exposes the setter to page actions", () => {
    const filter = renderFilter();
    filter.controls.onMonthPickerChange(null);
    filter.controls.onMonthPickerChange("invalid");
    filter.controls.onYearPickerChange(null);
    filter.controls.onYearPickerChange("invalid");
    filter.controls.onMonthPickerChange("2026-04-01");
    filter.controls.onYearPickerChange("2026-01-01");
    filter.controls.onClearFilter?.();
    filter.setPeriodFilter("2026-08");
    expect(filter.onPeriodChange.mock.calls).toEqual([
      ["2026-04"],
      ["2026"],
      [undefined],
      ["2026-08"],
    ]);
  });

  test.each([
    ["Ledger", parseLedgerExplicitPeriod, clampLedgerExplicitPeriodToBounds],
    [
      "Transactions",
      parseTransactionsExplicitPeriod,
      clampTransactionsExplicitPeriodToBounds,
    ],
  ] as const)(
    "keeps the shortened span through %s selection and navigation",
    (_, parsePeriod, clampPeriod) => {
      const bookStart = new Date("2023-07-15");
      const filter = renderFilter({
        period: "5y-2025",
        parsePeriod,
        clampPeriod,
        clampMinDate: bookStart,
        navigationMinDate: bookStart,
        currentDate: new Date("2026-07-15"),
        maxDate: new Date("2030-01-01"),
      });
      expect(filter.selectedPeriod).toMatchObject({
        value: "5y-2025",
        label: "2024–2025",
        month: null,
      });
      expect(filter.controls.selectedPeriodLabel).toBe(
        "Period Totals · 2024–2025",
      );
      expect(filter.controls.canGoToNextPeriod).toBe(false);
      expect(filter.controls.multiYear?.minYearPickerDate.getFullYear()).toBe(
        2024,
      );
      expect(filter.controls.multiYear?.maxYearPickerDate.getFullYear()).toBe(
        2025,
      );
      expect(filter.controls.minYearPickerDate.getFullYear()).toBe(2023);
      expect(filter.controls.maxYearPickerDate.getFullYear()).toBe(2030);
      filter.controls.onPeriodStep(-1);
      filter.controls.onYearPickerChange("2024-01-01", "multi-year");
      filter.controls.onYearPickerChange("2026-01-01", "year");
      expect(filter.onPeriodChange.mock.calls).toEqual([
        ["5y-2024"],
        ["5y-2024"],
        ["2026"],
      ]);
    },
  );

  test("limits balance account browsing without trimming the selected years", () => {
    const filter = renderFilter({
      period: "5y-2029",
      clampMinDate: new Date("2010-01-01"),
      navigationMinDate: new Date("2025-07-01"),
      currentDate: new Date("2026-07-15"),
      maxDate: new Date("2030-01-01"),
    });
    expect(filter.selectedPeriod).toMatchObject({
      value: "5y-2025",
      label: "2021–2025",
    });
    expect(filter.controls.multiYear?.minYearPickerDate.getFullYear()).toBe(
      2025,
    );
    expect(filter.controls.canGoToPreviousPeriod).toBe(false);
    expect(filter.controls.canGoToNextPeriod).toBe(false);
  });

  test("keeps a linked range but disables both arrows before the first active year closes", () => {
    const filter = renderFilter({
      period: "5y-2024",
      clampMinDate: new Date("2010-01-01"),
      navigationMinDate: new Date("2026-03-15"),
      currentDate: new Date("2026-07-15"),
    });

    expect(filter.selectedPeriod).toMatchObject({
      value: "5y-2024",
      label: "2020–2024",
    });
    expect(filter.controls.canGoToPreviousPeriod).toBe(false);
    expect(filter.controls.canGoToNextPeriod).toBe(false);
    filter.controls.onPeriodStep(-1);
    filter.controls.onPeriodStep(1);
    expect(filter.onPeriodChange).not.toHaveBeenCalled();
  });

  test("keeps the empty multi-year selection distinct from All Periods", () => {
    const filter = renderFilter({ period: "3y-2025" });
    expect(filter.hasPeriodFilter).toBe(true);
    expect(filter.controls.selectedPeriodLabel).toBe("No complete years yet");
    expect(filter.controls.canGoToPreviousPeriod).toBe(false);
    expect(filter.controls.canGoToNextPeriod).toBe(false);
  });

  test("uses the configured locale for labels", () => {
    const filter = renderFilter({ locale: "de-CH" });
    expect(filter.controls.selectedPeriodLabel).toBe("Mai 2026");
  });
});

test.each([
  ["all-time_2012-07-15_2026-07-14", /Jul 15, 2012.*Jul 14, 2026/],
  ["all-complete-years_2013-01-01_2025-12-31", /Jan 1, 2013.*Dec 31, 2025/],
] as const)(
  "preserves lifetime totals for %s even before the account's first booking",
  (period, label) => {
    for (const [parsePeriod, clampPeriod] of [
      [parseLedgerExplicitPeriod, clampLedgerExplicitPeriodToBounds],
      [
        parseTransactionsExplicitPeriod,
        clampTransactionsExplicitPeriodToBounds,
      ],
    ] as const) {
      const filter = renderFilter({
        period,
        locale: "en-US",
        clampMinDate: new Date("2012-07-15"),
        parsePeriod,
        clampPeriod,
        currentDate: new Date("2027-01-01"),
      });
      expect(filter.selectedPeriod?.value).toBe(period);
      expect(filter.controls.selectedPeriodLabel).toContain("Period Totals");
      expect(filter.controls.selectedPeriodLabel).toMatch(label);
      expect(filter.controls.canGoToNextPeriod).toBe(false);
      expect(filter.controls.canGoToPreviousPeriod).toBe(false);
      filter.controls.onPeriodStep(1);
      filter.controls.onPeriodStep(-1);
      expect(filter.onPeriodChange).not.toHaveBeenCalled();
    }
  },
);
