import type { LoadBreakdownComparisons } from "./-breakdown/-use-breakdown-comparisons";
import { baseOverview } from "./-page-view.story-fixtures";
import type { LoadBreakdownAverages } from "./-breakdown/-use-breakdown-averages";

const fee = {
  id: "account:fees",
  label: "Fees",
  kind: "account" as const,
  amount: 20,
};
const feeRow = { ...fee, children: [] };

export const feeOverview = {
  ...baseOverview,
  stats: {
    ...baseOverview.stats,
    expenses: 20,
    savings: 7980,
    totalReturn: 9680,
  },
  expenseBreakdown: {
    ...baseOverview.expenseBreakdown,
    items: [{ ...fee, percentage: 100 }],
    hierarchy: [feeRow],
    tableHierarchy: [feeRow],
    totalAmount: fee.amount,
  },
};

export const snapshot = {
  bookRevision: "example",
  referenceCurrency: baseOverview.referenceCurrency,
  periodDateRange: baseOverview.periodDateRange,
};

export const loadAverages: LoadBreakdownAverages = async () => ({
  ...snapshot,
  averages: {
    count: 12,
    ranges: [
      { from: "2025-03-01T00:00:00.000Z", to: baseOverview.periodDateRange.to },
    ],
    expense: {
      skipped: 1,
      total: 430.5,
      rows: [
        {
          id: "account:travel",
          parentId: undefined,
          name: "Travel",
          kind: "account",
          average: 30.5,
        },
        {
          id: "group:food",
          parentId: undefined,
          name: "Food",
          kind: "group",
          average: 400,
        },
        {
          id: "account:account-groceries",
          parentId: "group:food",
          name: "Groceries",
          kind: "account",
          average: 400,
        },
      ],
    },
    income: {
      skipped: 0,
      total: 800,
      rows: [
        {
          id: "account:consulting",
          parentId: undefined,
          name: "Consulting",
          kind: "account",
          average: 800,
        },
      ],
    },
  },
});

export const january = {
  periodValue: "2026-01",
  from: "2026-01-01",
  to: "2026-01-31",
};

export const loadComparisons: LoadBreakdownComparisons = async ({ data }) => {
  const periods =
    data.mode === "previous"
      ? [january]
      : [
          { periodValue: "2025-12", from: "2025-12-01", to: "2025-12-31" },
          january,
        ];
  const amount = 3000 / periods.length;
  return {
    ...snapshot,
    mode: data.mode,
    periods,
    averages: {
      count: periods.length,
      ranges: periods.map(({ from, to }) => ({ from, to })),
      expense: {
        skipped: 1,
        total: amount + 1320,
        rows: [
          {
            id: "group:housing",
            name: "Housing",
            parentId: undefined,
            kind: "group",
            average: 1320,
          },
          {
            id: "account:account-rent",
            name: "Rent",
            parentId: "group:housing",
            kind: "account",
            average: 1320,
          },
          {
            id: "account:travel",
            kind: "account",
            name: "Travel",
            parentId: undefined,
            average: amount,
          },
          {
            id: "account:fees",
            kind: "account",
            name: "Fees",
            parentId: undefined,
            average: null,
          },
        ],
      },
      income: { skipped: 0, total: 0, rows: [] },
    },
  };
};
