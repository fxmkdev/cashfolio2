import { Temporal } from "@/shared/temporal";
import type { PeriodHistoryResponse } from "@/server/period-history";

const points: PeriodHistoryResponse["points"] = Array.from(
  { length: 48 },
  (_, index) => {
    const month = Temporal.PlainYearMonth.from("2023-01").add({
      months: index,
    });
    return {
      periodValue: month.toString(),
      periodLabel: month.toString(),
      periodEndDate:
        month.toPlainDate({ day: month.daysInMonth }).toString() +
        "T00:00:00.000Z",
      // Both outliers are in the first 24 points but outside the default 1Y.
      totalReturn: index === 27 ? -100 : index === 28 ? 100 : 1,
      savings: 1,
      cashFlow: 1,
      income: 1,
      expenses: 0,
      gainsLosses: 0,
      assets: (index + 1) * 1_500,
      liabilities: (index + 1) * 500,
      netWorth: (index + 1) * 1_000,
    };
  },
);
export const history: PeriodHistoryResponse = {
  referenceCurrency: "CHF",
  hasCashAccounts: true,
  points,
  openingBalancePoint: {
    date: "2022-12-31T00:00:00.000Z",
    label: "Opening Balance",
    assets: 0,
    liabilities: 0,
    netWorth: 0,
  },
  scopeOptions: {
    cashFlow: [],
    income: [],
    expenses: [],
    gainsLosses: [],
    netWorth: [],
  },
  scopeSelection: {
    cashFlow: "total",
    income: "total",
    expenses: "total",
    gainsLosses: "total",
    netWorth: "total",
  },
};

const salaryPoints = points.map((point) => ({
  ...point,
  income: point.periodValue === "2025-01" ? 1200 : 0,
}));
export const salary = {
  full: salaryPoints,
  recent: salaryPoints.slice(-24),
};

const yearly = points.slice(-12).map((point, index) => ({
  ...point,
  periodValue: String(2015 + index),
  periodLabel: String(2015 + index),
  periodEndDate: `${2015 + index}-12-31T00:00:00.000Z`,
}));
export const fixtures = {
  month: {
    recent: points.slice(-24),
    full: history,
    short: {
      points: points.slice(-8),
      openingBalancePoint: {
        ...history.openingBalancePoint,
        date: "2026-04-30T00:00:00.000Z",
      },
    },
  },
  year: {
    recent: yearly.slice(-10),
    full: {
      points: yearly,
      openingBalancePoint: {
        ...history.openingBalancePoint,
        date: "2014-12-31T00:00:00.000Z",
      },
    },
    short: {
      points: yearly.slice(-3),
      openingBalancePoint: {
        ...history.openingBalancePoint,
        date: "2023-12-31T00:00:00.000Z",
      },
    },
  },
};
