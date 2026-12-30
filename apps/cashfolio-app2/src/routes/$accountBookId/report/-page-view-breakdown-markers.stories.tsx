import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { chooseComparison, reportPageStoryMeta } from "./-page-view.story-meta";
import {
  baseOverview,
  deriveOverviewFromSelectedPeriodValue,
} from "./-page-view.story-fixtures";
import type {
  CategoryAverages,
  LoadBreakdownAverages,
} from "./-breakdown/-use-breakdown-averages";

const meta = { ...reportPageStoryMeta, title: "Screens/Report/Overview" };
export default meta;
type Story = StoryObj<typeof meta>;

function categoryAverages(
  nodes: typeof baseOverview.expenseBreakdown.hierarchy,
  amounts: Record<string, number>,
): CategoryAverages {
  const rows: CategoryAverages["rows"] = [];
  function visit(items: typeof nodes, parentId?: string) {
    for (const item of items) {
      rows.push({
        id: item.id,
        name: item.label,
        parentId,
        kind: item.kind,
        average: amounts[item.label],
      });
      visit(item.children, item.id);
    }
  }
  visit(nodes);
  return {
    rows,
    skipped: 0,
    total: nodes.reduce((sum, item) => sum + amounts[item.label], 0),
  };
}

const snapshot = {
  bookRevision: "example",
  referenceCurrency: baseOverview.referenceCurrency,
  periodDateRange: baseOverview.periodDateRange,
};

const load: LoadBreakdownAverages = async () => ({
  ...snapshot,
  averages: {
    count: 12,
    ranges: [
      { from: "2025-03-01T00:00:00.000Z", to: baseOverview.periodDateRange.to },
    ],
    expense: categoryAverages(baseOverview.expenseBreakdown.hierarchy, {
      Housing: 2450,
      Rent: 2200,
      Utilities: 250,
      Food: 1150,
      Groceries: 750,
      Dining: 400,
      Transportation: 1050,
      Transit: 450,
      Fuel: 600,
      Subscriptions: 500,
      Other: 320,
      "Other Expense": 320,
    }),
    income: categoryAverages(baseOverview.incomeBreakdown.hierarchy, {
      Salary: 5800,
      "Main Salary": 5800,
      Investments: 1850,
      Dividends: 1500,
      Interest: 350,
      "Other Income": 420,
    }),
  },
});

export const MonthlyAverageMarkers: Story = {
  name: "Monthly Average Markers Interaction Test",
  args: { loadBreakdownAverages: fn(load) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => {
      expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
      expect(canvas.queryByText("Loading averages…")).toBeNull();
    });
    for (const name of ["Income", "Cash Flow", "Expenses"]) {
      await userEvent.click(canvas.getByRole("radio", { name }));
      await expect(canvas.getByTestId("period-breakdown-chart")).toBeVisible();
      await expect(canvas.queryByText("Monthly Average")).toBeNull();
    }
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
  },
  tags: ["regression", "!autodocs"],
};

const ytd = {
  ...deriveOverviewFromSelectedPeriodValue("ytd"),
  periodDateRange: {
    from: "2026-01-01T00:00:00.000Z",
    to: "2026-03-27T00:00:00.000Z",
  },
};

export const YearlyAverageMarkers: Story = {
  name: "Year-to-Date Breakdown Averages Interaction Test",
  args: {
    overview: ytd,
    loadBreakdownComparisons: fn(),
    selectedPeriodValue: "ytd",
    loadBreakdownAverages: fn<LoadBreakdownAverages>(async (args) => {
      const { averages } = await load(args);
      return {
        ...snapshot,
        periodDateRange: ytd.periodDateRange,
        averages: averages && {
          ...averages,
          count: 3,
          ranges: [2023, 2024, 2025].map((year) => ({
            from: `${year}-01-01T00:00:00.000Z`,
            to: `${year}-03-27T00:00:00.000Z`,
          })),
        },
      };
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() => {
      expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
      expect(canvas.queryByText("Loading averages…")).toBeNull();
    });
    await expect(canvas.getByTestId("period-breakdown-chart")).toBeVisible();
    await expect(canvas.queryByText("Average (3 Years)")).toBeNull();
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    const chartType = within(canvas.getByLabelText("Breakdown Chart Type"));
    await userEvent.click(chartType.getByRole("radio", { name: "Table" }));
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await userEvent.hover(await table.findByText("Average (3 Years)"));
    await expect(
      await canvas.findByText(
        /Mar 27, 2023.*Mar 27, 2024.*Mar 27, 2025/,
        {},
        { timeout: 4000 },
      ),
    ).toBeVisible();
    await chooseComparison(canvasElement, "Historical Average");
    await table.findByText("Change");
    const salary = (await table.findByText("Salary")).closest<HTMLElement>(
      '[role="row"]',
    )!;
    await expect(await within(salary).findByText("+6.9%")).toBeVisible();
    await expect(table.getAllByText("Average (3 Years)")).toHaveLength(1);
    await expect(table.queryByText("Historical Average")).toBeNull();
    await chooseComparison(canvasElement, "Off");
    await expect(table.queryByText("Change")).toBeNull();
    await expect(await table.findByText("Average (3 Years)")).toBeVisible();
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
    await expect(args.loadBreakdownComparisons).not.toHaveBeenCalled();
  },
  tags: ["regression", "!autodocs"],
};

export const PartialMonthBreakdown: Story = {
  name: "Partial Month Breakdown Interaction Test",
  args: {
    overview: { ...baseOverview, minBookingDate: "2026-02-10T00:00:00.000Z" },
    loadBreakdownAverages: fn(async () => ({ ...snapshot, averages: null })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByTestId("period-breakdown-chart"),
    ).toBeVisible();
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
    const chartType = within(canvas.getByLabelText("Breakdown Chart Type"));
    await userEvent.click(chartType.getByRole("radio", { name: "Table" }));
    await expect(await canvas.findByText("Monthly Average")).toBeVisible();
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
  },
  tags: ["regression", "!autodocs"],
};
