import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { baseOverview } from "./-page-view.story-fixtures";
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
    from: "2025-03-01T00:00:00.000Z",
    to: baseOverview.periodDateRange.to,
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
    await expect(await canvas.findByText("Monthly Average")).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    await expect(canvas.getByText("Monthly Average")).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Cash Flow" }));
    await expect(canvas.queryByText("Monthly Average")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("radio", { name: "Expenses" }));
    await expect(canvas.getByText("Monthly Average")).toBeVisible();
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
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
