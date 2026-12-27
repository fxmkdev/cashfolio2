import { englishReportT } from "@/shared/reporting/report-test-support";
import { DEFAULT_THEME } from "@mantine/core";
import { describe, expect, it } from "vitest";
import { getDashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { historyMetricOptions } from "@/shared/reporting/history-metric";
import {
  matchesReportHistory,
  monthlyHistoryOptions,
  reportHistoryWindow,
} from "./monthly-history";

describe("reportHistoryWindow", () => {
  it.each([
    ["2025-07-01", "2026-06-30", 12, "2026-07"],
    ["2026-03-15", "2026-06-30", 4, "2026-07"],
    ["2026-06-15", "2026-06-30", 1, "2026-07"],
    ["2024-01-01", "2024-12-31", 12, "2025-01"],
    ["2025-05-01", "2025-12-31", 8, "2026-01"],
    ["2026-01-01", "2026-09-15", 9, undefined],
    ["2026-05-01", "2026-09-15", 5, undefined],
    ["2026-09-01", "2026-09-01", 1, undefined],
    // On September 1, the report may end on August 31.
    ["2026-01-01", "2026-08-31", 8, "2026-09"],
  ] as const)("requests only %s through %s", (from, to, pageSize, before) => {
    expect(
      reportHistoryWindow({
        periodDateRange: {
          from: from + "T00:00:00.000Z",
          to: to + "T00:00:00.000Z",
        },
        currentMonthValue: "2026-09",
      }),
    ).toEqual({ pageSize, before });
  });
});

describe("matchesReportHistory", () => {
  const overview = {
    bookRevision: "rev",
    referenceCurrency: "CHF",
    periodDateRange: {
      from: "2024-02-01T00:00:00.000Z",
      to: "2024-03-12T00:00:00.000Z",
    },
    minBookingDate: "2024-02-14T00:00:00.000Z",
  };
  const feb = {
    periodValue: "2024-02",
    periodEndDate: "2024-02-29T00:00:00.000Z",
  };
  const mar = {
    periodValue: "2024-03",
    periodEndDate: overview.periodDateRange.to,
  };
  const batch = {
    revision: "rev",
    referenceCurrency: "CHF",
    points: [feb, mar],
  };
  it("accepts the same book snapshot, leap month and partial final month", () => {
    expect(matchesReportHistory(overview, batch)).toBe(true);
  });
  it.each([
    { revision: "changed" },
    { referenceCurrency: "EUR" },
    { points: [mar] },
    { points: [feb, feb] },
    { points: [{ ...feb, periodEndDate: "2024-02-28" }, mar] },
    { points: [feb, { ...mar, periodEndDate: "2024-03-13" }] },
    { points: [] },
  ])("rejects mismatched history %j", (change) => {
    expect(matchesReportHistory(overview, { ...batch, ...change })).toBe(false);
  });
  it("permits an empty year before the book started", () => {
    expect(
      matchesReportHistory(
        { ...overview, minBookingDate: "2025-01-01T00:00:00.000Z" },
        { ...batch, points: [] },
      ),
    ).toBe(true);
  });
});

describe("monthlyHistoryOptions", () => {
  it.each(historyMetricOptions(englishReportT))(
    "shows one series for $label",
    ({ value: metric, label }) => {
      const point = {
        periodValue: "2025-05",
        periodLabel: "May 2025",
        periodEndDate: "2025-05-31T00:00:00.000Z",
        totalReturn: 320,
        savings: 300,
        cashFlow: 260,
        income: 900,
        expenses: 600,
        gainsLosses: 20,
        assets: 1300,
        liabilities: 200,
        netWorth: 1100,
      };
      const options = monthlyHistoryOptions(
        {
          metric,
          points: [point],
          locale: "en-US",
          currencyFormatter: new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
          }),
          colors: getDashboardChartThemeColors({
            theme: DEFAULT_THEME,
            isDarkMode: false,
          }),
        },
        englishReportT,
      );
      const balance = ["assets", "liabilities", "netWorth"].includes(metric);
      expect(options.data).toMatchObject([{ ...point, month: "May" }]);
      expect(options.series).toMatchObject([
        {
          type: balance ? "area" : "bar",
          xKey: "month",
          yKey: metric,
          yName: label,
          ...(balance ? { marker: { enabled: true } } : {}),
        },
      ]);
      expect(options.navigator).toBeUndefined();
      expect(options.ranges).toBeUndefined();
    },
  );
});
