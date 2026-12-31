import { describe, expect, test } from "vitest";
import {
  getDefaultReportPageSessionState,
  parseStoredReportPageSessionState,
} from "./-page-session-state";

describe("getDefaultReportPageSessionState", () => {
  test("defaults gains/losses chart to waterfall with empty drill path", () => {
    expect(getDefaultReportPageSessionState()).toMatchObject({
      comparison: "off",
      selectedGainsLossesChartType: "waterfall",
      selectedChartType: "bar",
      selectedAllocationChartType: "donut",
      drillPathByBreakdown: {
        expense: [],
        income: [],
      },
      selectedGrouping: "accountStructure",
      drillPathsByGrouping: {
        accountStructure: { gainsLosses: [] },
        assetClass: { gainsLosses: [] },
      },
    });
  });
});

describe("parseStoredReportPageSessionState", () => {
  test("restores independent short-range choices without accepting annual or Month units", () => {
    const saved = parseStoredReportPageSessionState({
      showAs: {
        "all-time": "annualAverage",
        "all-complete-years": "monthlyAverage",
        year: "monthlyAverage",
        rolling: "total",
        month: "monthlyAverage",
        5: "annualAverage",
      },
      comparison: "average",
    });
    expect(saved.showAs).toEqual({
      "all-time": "annualAverage",
      "all-complete-years": "monthlyAverage",
      year: "monthlyAverage",
      rolling: "total",
      5: "annualAverage",
    });
    expect(saved.comparison).toBe("average");
    expect(
      parseStoredReportPageSessionState({
        showAs: { year: "annualAverage", rolling: "monthlyAverage" },
      }).showAs,
    ).toEqual({ rolling: "monthlyAverage" });
  });

  test("keeps explicit units per fixed span independently of comparison and legacy paths", () => {
    const state = parseStoredReportPageSessionState({
      comparison: "previous",
      showAs: {
        3: "total",
        5: "monthlyAverage",
        10: "weekly",
        12: "annualAverage",
      },
      drillPathByBreakdown: { expense: ["group:food"] },
    });
    expect(state.showAs).toEqual({ 3: "total", 5: "monthlyAverage" });
    expect(state.comparison).toBe("previous");
    expect(state.drillPathByBreakdown.expense).toEqual(["group:food"]);
    expect(parseStoredReportPageSessionState({ showAs: null }).showAs).toEqual(
      {},
    );
  });
  test.each([
    "previous",
    "average",
    "off",
    "lastYear",
    "months_2024-09-01_2024-09-30",
    "years_2023-01-01_2024-12-31",
  ])("remembers the %s comparison setting", (comparison) => {
    expect(parseStoredReportPageSessionState({ comparison }).comparison).toBe(
      comparison,
    );
  });
  test("turns comparisons off for missing or invalid settings", () => {
    expect(parseStoredReportPageSessionState({}).comparison).toBe("off");
    expect(
      parseStoredReportPageSessionState({ comparison: "invalid" }).comparison,
    ).toBe("off");
  });
  test("restores independent grouping paths and sanitizes malformed state", () => {
    const parsed = parseStoredReportPageSessionState({
      selectedGrouping: "assetClass",
      drillPathsByGrouping: {
        accountStructure: {
          allocation: { asset: ["group:pension"], liability: [] },
          gainsLosses: ["group:pension"],
        },
        assetClass: {
          allocation: { asset: ["asset-class:EQUITIES"], liability: null },
          gainsLosses: ["asset-class:EQUITIES", 42, " "],
        },
      },
    });
    expect(parsed.selectedGrouping).toBe("assetClass");
    expect(parsed.drillPathsByGrouping.accountStructure.gainsLosses).toEqual([
      "group:pension",
    ]);
    expect(parsed.drillPathsByGrouping.assetClass).toEqual({
      allocation: { asset: ["asset-class:EQUITIES"], liability: [] },
      gainsLosses: ["asset-class:EQUITIES"],
    });
    expect(
      parseStoredReportPageSessionState({
        selectedGrouping: "bogus",
        drillPathsByGrouping: { assetClass: 1 },
      }).selectedGrouping,
    ).toBe("accountStructure");
  });
  test("restores persisted gains/losses chart type and drill path", () => {
    const parsed = parseStoredReportPageSessionState({
      selectedBreakdown: "income",
      selectedChartType: "bar",
      selectedAllocationBreakdown: "liability",
      selectedAllocationChartType: "table",
      selectedGainsLossesChartType: "table",
      drillPathByBreakdown: {
        expense: ["group:a"],
        income: ["group:b"],
      },
      drillPathByAllocationBreakdown: {
        asset: ["group:c"],
        liability: ["group:d"],
      },
      drillPathByGainsLosses: ["unit-type:fx", "unit:fx:USD"],
    });

    expect(parsed).toMatchObject({
      selectedBreakdown: "income",
      selectedChartType: "bar",
      selectedAllocationBreakdown: "liability",
      selectedAllocationChartType: "table",
      selectedGainsLossesChartType: "table",
      drillPathByBreakdown: {
        expense: ["group:a"],
        income: ["group:b"],
      },
      drillPathsByGrouping: {
        accountStructure: {
          allocation: { asset: ["group:c"], liability: ["group:d"] },
          gainsLosses: [],
        },
        assetClass: {
          allocation: { asset: [], liability: [] },
          gainsLosses: ["unit-type:fx", "unit:fx:USD"],
        },
      },
    });
  });

  test.each(["bar", "table"])(
    "falls back from Cash Flow to Expenses and preserves %s and category paths",
    (selectedChartType) => {
      const paths = { expense: ["group:a"], income: ["group:b"] };
      const parsed = parseStoredReportPageSessionState({
        selectedBreakdown: "cashFlow",
        selectedChartType,
        drillPathByBreakdown: { ...paths, cashFlow: ["group:cash"] },
      });

      expect(parsed.selectedBreakdown).toBe("expense");
      expect(parsed.selectedChartType).toBe(selectedChartType);
      expect(parsed.drillPathByBreakdown).toEqual(paths);
    },
  );

  test("keeps backward compatibility with legacy stored state", () => {
    const parsed = parseStoredReportPageSessionState({
      selectedBreakdown: "expense",
      selectedChartType: "donut",
      selectedAllocationBreakdown: "asset",
      selectedAllocationChartType: "bar",
      drillPathByBreakdown: { expense: ["group:e"], income: [] },
      drillPathByAllocationBreakdown: {
        asset: ["group:a"],
        liability: ["group:l"],
      },
    });

    expect(parsed.selectedGainsLossesChartType).toBe("waterfall");
    expect(parsed.selectedChartType).toBe("bar");
    expect(parsed.selectedAllocationChartType).toBe("donut");
    expect(parsed.drillPathsByGrouping.assetClass.gainsLosses).toEqual([]);
  });

  test.each(["donut", "bar", null, "invalid"])(
    "normalizes removed or invalid modes (%s) and preserves Table",
    (legacyMode) => {
      const parsed = parseStoredReportPageSessionState({
        selectedChartType: legacyMode === "bar" ? "donut" : legacyMode,
        selectedAllocationChartType:
          legacyMode === "donut" ? "bar" : legacyMode,
        drillPathByBreakdown: { expense: ["group:expense"] },
        drillPathByAllocationBreakdown: { asset: ["group:asset"] },
      });
      expect(parsed.selectedChartType).toBe("bar");
      expect(parsed.selectedAllocationChartType).toBe("donut");
      expect(parsed.drillPathByBreakdown.expense).toEqual(["group:expense"]);
      expect(
        parsed.drillPathsByGrouping.accountStructure.allocation.asset,
      ).toEqual(["group:asset"]);
      const table = parseStoredReportPageSessionState({
        selectedChartType: "table",
        selectedAllocationChartType: "table",
      });
      expect(table.selectedChartType).toBe("table");
      expect(table.selectedAllocationChartType).toBe("table");
    },
  );
});
