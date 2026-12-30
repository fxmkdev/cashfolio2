import { baseOverview } from "./-page-view.story-fixtures";
import type { LoadBreakdownAverages } from "./-breakdown/-use-breakdown-averages";

export const snapshot = {
  bookRevision: "example",
  referenceCurrency: baseOverview.referenceCurrency,
  periodDateRange: baseOverview.periodDateRange,
};

export const loadAverages: LoadBreakdownAverages = async () => ({
  ...snapshot,
  averages: {
    count: 12,
    from: "2025-03-01T00:00:00.000Z",
    to: baseOverview.periodDateRange.to,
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
