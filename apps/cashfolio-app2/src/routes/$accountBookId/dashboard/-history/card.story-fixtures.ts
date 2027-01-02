import { Temporal } from "@/shared/temporal";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import type { LoadReportHistory } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

export const overview = {
  ...deriveOverviewFromSelectedPeriodValue("2026"),
  minBookingDate: "2025-12-15T00:00:00.000Z",
  historyScopeTotals: {
    expenses: { "account:groceries": 600, "group:food": 600 },
    cashFlow: {},
    income: {},
  },
  periodDateRange: {
    from: "2026-01-01T00:00:00.000Z",
    to: "2026-03-27T00:00:00.000Z",
  },
};
export const historyBatch: ReportHistoryBatch = {
  scopeSelection: {
    income: "total",
    expenses: "total",
    cashFlow: "total",
    gainsLosses: "total",
    netWorth: "total",
  },
  scopeOptions: {
    income: [],
    cashFlow: [],
    netWorth: [],
    gainsLosses: [],
    expenses: [
      { value: "group:food", kind: "group", label: "Food" },
      {
        value: "account:groceries",
        kind: "account",
        label: "Food / Groceries",
        treeLabel: "Groceries",
        parentValue: "group:food",
      },
    ],
  },
  revision: "example",
  referenceCurrency: "CHF",
  points: [
    {
      periodValue: "2026-01",
      periodLabel: "January 2026",
      periodEndDate: "2026-01-31",
      income: 2500,
      expenses: 1500,
      savings: 1000,
      cashFlow: 600,
      gainsLosses: 500,
      totalReturn: 1500,
      assets: 306000,
      liabilities: 63700,
      netWorth: 242300,
    },
    {
      periodValue: "2026-02",
      periodLabel: "February 2026",
      periodEndDate: "2026-02-28",
      income: 2500,
      expenses: 2800,
      savings: -300,
      cashFlow: -100,
      gainsLosses: -200,
      totalReturn: -500,
      assets: 306800,
      liabilities: 65000,
      netWorth: 241800,
    },
    {
      periodValue: "2026-03",
      periodLabel: "March 2026",
      periodEndDate: "2026-03-27",
      income: 3000,
      expenses: 1200,
      savings: 1800,
      cashFlow: 1600,
      gainsLosses: 1400,
      totalReturn: 3200,
      assets: 310000,
      liabilities: 65000,
      netWorth: 245000,
    },
  ],
};
export const loadHistory: LoadReportHistory = async ({ data }) => {
  const batch = data.expenseScope
    ? {
        ...historyBatch,
        scopeSelection: {
          ...historyBatch.scopeSelection,
          expenses: data.expenseScope,
        },
        points: historyBatch.points.map((point, index) => ({
          ...point,
          expenses: [450, 0, 150][index],
        })),
      }
    : historyBatch;
  if (data.annualReport && data.granularity === "year" && data.lifetimePeriod) {
    const [, from, to] = data.lifetimePeriod.split("_");
    return {
      ...batch,
      points: Array.from({ length: data.pageSize }, (_, i) => {
        const year = String(Number(from.slice(0, 4)) + i);
        return {
          ...batch.points[0],
          periodValue: year,
          periodLabel: year,
          periodStartDate: i ? year + "-01-01" : from,
          periodEndDate: i === data.pageSize - 1 ? to : year + "-12-31",
        };
      }),
    };
  }
  return data.comparisonPeriod ? { ...batch, points: [] } : batch;
};
// February is the last closed month. March reports can use a partial cutoff.
export function monthlyActuals({
  before,
  pageSize,
}: Parameters<LoadReportHistory>[0]["data"]): ReportHistoryBatch {
  const cutoff = "2026-03-17";
  const end = before
    ? Temporal.PlainYearMonth.from(before).subtract({ months: 1 })
    : Temporal.PlainYearMonth.from(cutoff.slice(0, 7));
  return {
    ...historyBatch,
    points: Array.from({ length: pageSize }, (_, index) => {
      const month = end.subtract({ months: pageSize - index - 1 });
      const periodValue = month.toString();
      return {
        ...historyBatch.points[0],
        periodValue,
        periodLabel: periodValue,
        periodEndDate:
          periodValue === cutoff.slice(0, 7)
            ? cutoff
            : month.toPlainDate({ day: month.daysInMonth }).toString(),
      };
    }),
  };
}
export const olderBook = { ...overview, minBookingDate: "2021-03-01" };
export const loadWithPriorMonths: LoadReportHistory = async (request) => {
  const batch = await loadHistory(request);
  if (request.data.comparisonPeriod) {
    return {
      ...batch,
      points: historyBatch.points.map((point, index) => ({
        ...point,
        periodValue: String(2023 + index),
        periodEndDate: `${2023 + index}-03-27`,
        expenses: request.data.expenseScope
          ? [300, 400, 500][index]
          : point.expenses,
      })),
    };
  }
  if (request.data.annualReport || request.data.before !== "2026-01")
    return batch;
  return {
    ...batch,
    scopeOptions: {
      ...batch.scopeOptions,
      expenses: [
        ...batch.scopeOptions.expenses,
        { value: "account:old", kind: "account", label: "Old Groceries" },
      ],
    },
    points: Array.from({ length: request.data.pageSize }, (_, index) => {
      const month = Temporal.PlainYearMonth.from("2026-01").subtract({
        months: request.data.pageSize - index,
      });
      return {
        ...batch.points[0],
        periodValue: month.toString(),
        periodLabel: month.toString(),
        periodEndDate: month.toPlainDate({ day: month.daysInMonth }).toString(),
        totalReturn: 200,
        expenses: request.data.expenseScope ? 75 : 1200,
      };
    }),
  };
};

export const loadWithStalePriorMonths: LoadReportHistory = async (request) => {
  const batch = await loadWithPriorMonths(request);
  return request.data.before ? { ...batch, revision: "outdated" } : batch;
};

export const december = {
  ...deriveOverviewFromSelectedPeriodValue("2025"),
  periodDateRange: { from: "2025-12-01", to: "2025-12-31" },
  minBookingDate: "2025-12-01",
  historyScopeTotals: {
    ...overview.historyScopeTotals,
    expenses: { "account:groceries": 450, "group:food": 450 },
  },
};

export const yearToDate = {
  ...overview,
  minBookingDate: december.minBookingDate,
};

// A retained category may disappear when switching back to December.
export function loadWithDecember(available: boolean): LoadReportHistory {
  return async (request) => {
    const batch = await loadHistory(request);
    if (request.data.before !== "2026-01") return batch;
    const point = batch.points[0];
    return {
      ...batch,
      scopeOptions: available
        ? batch.scopeOptions
        : { ...batch.scopeOptions, expenses: [] },
      points: [
        {
          ...point,
          expenses:
            request.data.expenseScope && !available ? 0 : point.expenses,
          periodValue: "2025-12",
          periodLabel: "December 2025",
          periodEndDate: "2025-12-31",
        },
      ],
    };
  };
}

export const lookbackOverview = {
  ...deriveOverviewFromSelectedPeriodValue("2025-06"),
  maxDate: "2026-03-18",
  minBookingDate: "2019-03-14",
  periodDateRange: { from: "2025-06-01", to: "2025-06-30" },
};
