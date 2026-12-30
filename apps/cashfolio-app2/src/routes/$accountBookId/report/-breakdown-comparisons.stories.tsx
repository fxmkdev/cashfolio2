import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { chooseComparison, reportPageStoryMeta } from "./-page-view.story-meta";
import { baseOverview } from "./-page-view.story-fixtures";
import {
  snapshot,
  loadAverages,
  loadComparisons,
  january,
} from "./-breakdown.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/Breakdown Comparisons",
};
export default meta;
type Story = StoryObj<typeof meta>;

export const RefundOnlyComparison: Story = {
  name: "Refund Previous Period Marker Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...baseOverview,
      minBookingDate: january.from,
      stats: { ...baseOverview.stats, expenses: -20 },
      expenseBreakdown: {
        ...baseOverview.expenseBreakdown,
        items: [],
        hierarchy: [],
        totalAmount: 0,
        tableHierarchy: [
          {
            id: "account:refund",
            label: "Refund",
            kind: "account",
            amount: -20,
            children: [],
          },
        ],
      },
    },
    loadBreakdownComparisons: async ({ data }) => ({
      ...snapshot,
      mode: data.mode,
      periods: [january],
      averages: {
        count: 1,
        ranges: [january],
        income: { total: 0, skipped: 0, rows: [] },
        expense: { total: 0, skipped: 0, rows: [] },
      },
    }),
    loadBreakdownAverages: fn(loadAverages),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    await expect(
      await canvas.findByTestId("period-breakdown-chart"),
    ).toBeVisible();
    await expect(
      await canvas.findByTestId("period-breakdown-key"),
    ).toHaveTextContent("Current Period");
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
  },
};

export const ComparisonMarkerNavigation: Story = {
  name: "Comparison Marker Navigation Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...baseOverview,
      minBookingDate: january.from,
      expenseBreakdown: {
        ...baseOverview.expenseBreakdown,
        tableHierarchy: [
          {
            id: "account:rent",
            label: "Rent",
            kind: "account",
            amount: 1000,
            children: [],
          },
          {
            id: "account:food",
            label: "Food",
            kind: "account",
            amount: 250,
            children: [],
          },
        ],
      },
    },
    loadBreakdownComparisons: async ({ data }) => ({
      ...snapshot,
      mode: data.mode,
      periods: [january],
      averages: {
        count: 1,
        ranges: [january],
        income: { total: 0, skipped: 0, rows: [] },
        expense: {
          total: 1000,
          skipped: 0,
          rows: ["Food", "Travel"].map((name) => ({
            id: "account:" + name.toLowerCase(),
            name,
            kind: "account" as const,
            parentId: undefined,
            average: 500,
          })),
        },
      },
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    await canvas.findByTestId("period-breakdown-key");
    const chart = canvas.getByTestId("period-breakdown-chart");
    chart.scrollIntoView({ block: "center" });
    async function doubleClick(label: string, x: number, y: number) {
      const hit = await waitFor(async () => {
        const target = chart.querySelector<HTMLElement>(
          ".ag-charts-series-area",
        )!;
        const box = target.getBoundingClientRect();
        const coords = {
          clientX: box.left + box.width * x,
          clientY: box.top + box.height * y,
        };
        await userEvent.pointer({ target, coords });
        const tooltip = chart.querySelector(".ag-charts-tooltip");
        expect(tooltip).toBeVisible();
        expect(tooltip).toHaveTextContent(label);
        expect(tooltip).toHaveTextContent("500.00");
        return { target, coords };
      });
      await userEvent.pointer({ ...hit, keys: "[MouseLeft][MouseLeft]" });
    }
    // Rent sets the scale to 1,000. Both markers sit halfway across it.
    await doubleClick("Travel", 0.5, 5 / 6);
    await doubleClick("Food", 0.5, 0.5);
    await expect(args.onBreakdownAccountDoubleClick).not.toHaveBeenCalled();
    await doubleClick("Food", 0.125, 0.5);
    await waitFor(() =>
      expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith("food"),
    );
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledTimes(1);
  },
};

export const PeriodBreakdownComparison: Story = {
  name: "Category Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: { ...baseOverview, minBookingDate: "2025-12-01" },
    loadBreakdownAverages: fn(loadAverages),
    loadBreakdownComparisons: fn(loadComparisons),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(args.loadBreakdownComparisons).not.toHaveBeenCalled();
    await chooseComparison(canvasElement, "Previous Period");
    await expect(canvas.getByTestId("period-breakdown-chart")).toBeVisible();
    const key = await canvas.findByTestId("period-breakdown-key");
    await expect(key).toHaveTextContent("Current Period");
    await expect(key).toHaveTextContent(/Compared with .*2026/);
    await expect(
      canvas.queryByRole("button", { name: "Housing", pressed: true }),
    ).toBeNull();
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
    await expect(args.onBreakdownAccountDoubleClick).not.toHaveBeenCalled();
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await expect(key).not.toBeInTheDocument();
    await table.findByText("Travel");
    await table.findByText("+43.9%");
    await expect(
      await canvas.findByText(/Previous Period · 1 item was skipped/),
    ).toBeVisible();
    await expect(
      await canvas.findByText(/Monthly Average · 1 item was skipped/),
    ).toBeVisible();
    const fees = (await table.findByText("Fees")).closest<HTMLElement>(
      '[role="row"]',
    )!;
    const unavailable = fees.querySelector<HTMLElement>('[col-id="baseline"]')!;
    await expect(unavailable).toHaveTextContent("—");
    await userEvent.dblClick(unavailable);
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "fees",
      "2026-01",
    );
    const change = await table.findByText("Change");
    await userEvent.click(change);
    const travel = await table.findByText("-100%");
    const travelRow = travel.closest<HTMLElement>('[role="row"]')!;
    await waitFor(() => expect(travelRow).toHaveAttribute("row-index", "0"));
    const row = within(travelRow);
    await expect(row.getByText("Travel")).toBeVisible();
    await expect(row.getByText("30.50")).toBeVisible();
    await userEvent.dblClick(row.getByText("3,000.00"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "travel",
      "2026-01",
    );
    await userEvent.dblClick(row.getByText("Travel"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "travel",
    );
    await chooseComparison(canvasElement, "Historical Average");
    await table.findByText("-1,500.00");
    await userEvent.dblClick(row.getByText("1,500.00"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledTimes(3);
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    await table.findByText("Consulting");
    await expect(table.getByText("Historical Average")).toBeVisible();
    await chooseComparison(canvasElement, "Off");
    await expect(table.queryByText("Change")).toBeNull();
    await expect(table.getByText("Monthly Average")).toBeVisible();
    await expect(args.loadBreakdownComparisons).toHaveBeenCalledTimes(2);
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
  },
};

export const ComparisonMarkerModes: Story = {
  name: "Comparison Marker Modes Interaction Test",
  tags: ["regression", "!autodocs"],
  args: PeriodBreakdownComparison.args,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Historical Average");
    await expect(
      await canvas.findByTestId("period-breakdown-key"),
    ).toHaveTextContent("Average (2 Months)");
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    await expect(canvas.getByTestId("period-breakdown-key")).toHaveTextContent(
      "Average (2 Months)",
    );
    await userEvent.click(canvas.getByRole("radio", { name: "Cash Flow" }));
    await expect(canvas.queryByTestId("period-breakdown-key")).toBeNull();
    await userEvent.click(canvas.getByRole("radio", { name: "Expenses" }));
    await canvas.findByTestId("period-breakdown-key");
    await chooseComparison(canvasElement, "Off");
    await expect(canvas.queryByTestId("period-breakdown-key")).toBeNull();
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
  },
};

const retryComparisons = fn(loadComparisons);

export const RetryComparison: Story = {
  name: "Category Comparison Retry Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: { ...baseOverview, minBookingDate: "2025-12-01" },
    loadBreakdownAverages: fn(loadAverages),
    loadBreakdownComparisons: retryComparisons,
  },
  beforeEach: () => {
    retryComparisons.mockRejectedValueOnce(new Error("Offline"));
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    const error = await canvas.findByText(
      "Category comparisons could not be loaded.",
    );
    await expect(canvas.getByTestId("period-breakdown-chart")).toBeVisible();
    await expect(canvas.queryByTestId("period-breakdown-key")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
    await expect(
      await canvas.findByTestId("period-breakdown-key"),
    ).toBeVisible();
    await expect(error).not.toBeInTheDocument();
    await expect(args.loadBreakdownComparisons).toHaveBeenCalledTimes(2);
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
  },
};

export const MismatchedComparisonDates: Story = {
  name: "Stale Category Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: { ...baseOverview, minBookingDate: "2025-12-01" },
    loadBreakdownComparisons: async (args) => ({
      ...(await loadComparisons(args)),
      periods: [{ ...january, to: "2026-01-28" }],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    await expect(
      await canvas.findByText("Comparison data no longer matches this report."),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Reload Report" }),
    ).toBeVisible();
    await expect(canvas.queryByTestId("period-breakdown-key")).toBeNull();
  },
};
