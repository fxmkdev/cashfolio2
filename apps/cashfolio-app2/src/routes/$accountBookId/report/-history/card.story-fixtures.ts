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
export const loadHistory: LoadReportHistory = async ({ data }) =>
  data.expenseScope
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
export const olderBook = { ...overview, minBookingDate: "2021-03-01" };
export const loadWithPriorMonths: LoadReportHistory = async (request) => {
  const batch = await loadHistory(request);
  if (request.data.before !== "2026-01") return batch;
  return {
    ...batch,
    scopeOptions: { ...batch.scopeOptions, expenses: [] },
    points: Array.from({ length: request.data.pageSize }, (_, index) => {
      const month = Temporal.PlainYearMonth.from("2025-03").add({
        months: index,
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

export const december = {
  ...deriveOverviewFromSelectedPeriodValue("2025"),
  periodDateRange: { from: "2025-12-01", to: "2025-12-31" },
  minBookingDate: "2025-12-01",
  historyScopeTotals: {
    ...overview.historyScopeTotals,
    expenses: { "account:groceries": 450, "group:food": 450 },
  },
};
