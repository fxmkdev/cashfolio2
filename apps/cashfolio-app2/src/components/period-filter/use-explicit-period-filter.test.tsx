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
  test.each([
    ["months_2028-04-01_2028-05-31", "months_2028-02-01_2028-03-31"],
    ["months_2028-02-01_2028-04-30", "months_2028-01-01_2028-03-31"],
    ["years_2029-01-01_2030-12-31", "years_2027-01-01_2028-12-31"],
  ])(
    "keeps the span of %s within the destination ledger",
    (period, expected) => {
      const filter = renderFilter({
        period,
        clampMinDate: new Date("2020-01-01"),
        navigationMinDate: new Date("2020-01-01"),
        maxDate: new Date("2028-03-15"),
      });
      expect(filter.selectedPeriod?.value).toBe(expected);
      expect(filter.controls.picker.active).not.toBeNull();
      expect(filter.controls.canGoToPreviousPeriod).toBe(true);
      expect(filter.controls.canGoToNextPeriod).toBe(false);
    },
  );

  test("shortens a shifted range at book opening", () => {
    const filter = renderFilter({ period: "months_2027-01-01_2027-12-31" });
    expect(filter.selectedPeriod?.value).toBe("months_2026-01-08_2026-10-31");
  });

  test("keeps a valid link when the book opens after the destination maximum", () => {
    const period = "months_2027-01-01_2027-02-28";
    const filter = renderFilter({
      period,
      clampMinDate: new Date("2027-01-01"),
      navigationMinDate: new Date("2027-01-01"),
    });
    expect(filter.controls.picker.empty).toBe(true);
    expect(filter.selectedPeriod?.value).toBe(period);
  });

  test.each([
    "months_2026-09-01_2026-10-09",
    "months_2026-09-01_2026-10-31",
    "years_2026-01-08_2026-12-31",
  ])("preserves exact dates in a selectable ledger range %s", (period) => {
    expect(renderFilter({ period }).selectedPeriod?.value).toBe(period);
  });

  test("retains a custom Transactions range without applying ledger bounds", () => {
    const period = "months_2026-09-01_2026-12-31";
    const filter = renderFilter({
      period,
      parsePeriod: parseTransactionsExplicitPeriod,
      clampPeriod: clampTransactionsExplicitPeriodToBounds,
    });
    expect(filter.selectedPeriod?.value).toBe(period);
  });

  test("keeps an empty ledger period selected below its picker minimum", () => {
    const filter = renderFilter({ period: "2026-01" });
    expect(filter.selectedPeriod?.value).toBe("2026-01");
    expect(filter.controls.picker.active?.from.toString()).toBe("2026-01-08");
    expect(filter.controls.canGoToPreviousPeriod).toBe(false);
    filter.controls.onPeriodStep(1);
    expect(filter.onPeriodChange.mock.calls).toEqual([
      ["2026-03", "selection"],
    ]);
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
      expect(filter.controls.picker.active).toBeNull();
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
    expect(filter.controls.picker.max.toString()).toBe("2026-10-10");
    filter.controls.onPeriodStep(1);
    expect(filter.onPeriodChange).not.toHaveBeenCalled();
  });

  test("commits valid picker values, clears, and exposes the setter to page actions", () => {
    const filter = renderFilter();
    filter.controls.onPeriodChange("2026-04");
    filter.controls.onPeriodChange("2026");
    filter.controls.onClearFilter?.();
    filter.setPeriodFilter("2026-08");
    expect(filter.onPeriodChange.mock.calls).toEqual([
      ["2026-04", "selection"],
      ["2026", "selection"],
      [undefined, "selection"],
      ["2026-08", "selection"],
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
      expect(filter.controls.picker.active?.from.toString()).toBe("2024-01-01");
      expect(filter.controls.picker.max.year).toBe(2030);
      filter.controls.onPeriodStep(-1);
      expect(filter.onPeriodChange).not.toHaveBeenCalled();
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
    expect(filter.controls.picker.active?.from.year).toBe(2021);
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
