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
  name: "Refund Monthly Marker Interaction Test",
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
        from: january.from,
        to: january.to,
        income: { total: 0, skipped: 0, rows: [] },
        expense: { total: 0, skipped: 0, rows: [] },
      },
    }),
    loadBreakdownAverages: fn(async () => ({
      ...snapshot,
      averages: {
        count: 2,
        from: january.from,
        to: snapshot.periodDateRange.to,
        income: { total: 0, skipped: 0, rows: [] },
        expense: {
          total: -10,
          skipped: 0,
          rows: [
            {
              id: "account:refund",
              name: "Refund",
              kind: "account" as const,
              parentId: undefined,
              average: -10,
            },
          ],
        },
      },
    })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    await expect(
      await canvas.findByTestId("period-breakdown-chart"),
    ).toBeVisible();
    await expect(
      await canvas.findByRole("button", { name: "Refund", pressed: true }),
    ).toBeVisible();
    await waitFor(() =>
      expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1),
    );
    await expect(canvas.queryByText("Monthly Average")).toBeNull();
  },
};

async function checkLegend(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const housing = await canvas.findByRole("button", {
    name: "Housing",
    pressed: true,
  });
  const food = canvas.getByRole("button", { name: "Food", pressed: true });
  const travelToggle = canvas.getByRole("button", {
    name: "Travel",
    pressed: true,
  });
  await userEvent.click(housing);
  await expect(housing).toHaveAttribute("aria-pressed", "false");
  await expect(food).toHaveAttribute("aria-pressed", "true");
  housing.focus();
  await userEvent.keyboard("{Enter}");
  await expect(housing).toHaveAttribute("aria-pressed", "true");
  await userEvent.dblClick(housing);
  await expect(food).toHaveAttribute("aria-pressed", "false");
  await expect(travelToggle).toHaveAttribute("aria-pressed", "false");
  await expect(housing).toHaveAttribute("aria-pressed", "true");
  await expect(canvas.queryByText("Monthly Average")).toBeNull();
  await userEvent.dblClick(housing);
  await expect(travelToggle).toHaveAttribute("aria-pressed", "true");
  await expect(food).toHaveAttribute("aria-pressed", "true");
}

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
    await checkLegend(canvasElement);
    await expect(args.onBreakdownAccountDoubleClick).not.toHaveBeenCalled();
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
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

export const IsolateFromEmptyLegend: Story = {
  name: "Isolate From Empty Legend Interaction Test",
  tags: ["regression", "!autodocs"],
  args: PeriodBreakdownComparison.args,
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    await user.click(canvas.getByRole("radio", { name: "Income" }));
    const legend = within(
      await canvas.findByRole("group", { name: "Income Breakdown" }),
    );
    const salary = legend.getByRole("button", { name: "Salary" });
    const entries = legend.getAllByRole("button");
    await expect(entries.length).toBeGreaterThan(1);

    const gestures = [
      async () => {
        salary.focus();
        await user.keyboard("{Shift>}{Enter}{/Shift}");
      },
      () => user.dblClick(salary),
      async () => {
        await user.keyboard("{Shift>}");
        await user.click(salary);
        await user.keyboard("{/Shift}");
      },
    ];
    for (const isolate of gestures) {
      for (const entry of entries) await user.click(entry);
      await expect(
        legend.queryAllByRole("button", { pressed: true }),
      ).toHaveLength(0);
      await isolate();
      await expect(legend.getByRole("button", { pressed: true })).toBe(salary);
      await isolate();
      await expect(
        legend.getAllByRole("button", { pressed: true }),
      ).toHaveLength(entries.length);
    }
  },
};

export const DuplicateCategoryNames: Story = {
  name: "Same Name Category Legend Interaction Test",
  tags: ["regression", "!autodocs"],
  parameters: { colorScheme: "dark" },
  args: {
    ...PeriodBreakdownComparison.args,
    overview: {
      ...baseOverview,
      minBookingDate: "2025-12-01",
      expenseBreakdown: {
        ...baseOverview.expenseBreakdown,
        hierarchy: baseOverview.expenseBreakdown.hierarchy.map((row) =>
          row.id === "group:transport" ? { ...row, label: "Food" } : row,
        ),
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Historical Average");
    await canvas.findByRole("button", { name: "Travel", pressed: true });
    const [one, two] = canvas.getAllByRole("button", {
      name: "Food",
      pressed: true,
    });
    await userEvent.click(one);
    await expect(one).toHaveAttribute("aria-pressed", "false");
    await expect(two).toHaveAttribute("aria-pressed", "true");
    two.focus();
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await expect(
      canvas.getByRole("button", { name: "Housing" }),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(two).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
    await expect(one).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(two);
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    await expect(
      await canvas.findByRole("button", { name: "Salary", pressed: true }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Expenses" }));
    await expect(
      await canvas.findAllByRole("button", { name: "Food", pressed: true }),
    ).toHaveLength(2);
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
    await expect(
      await canvas.findByText(/Monthly Average · 1 item was skipped/),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Retry" }));
    await expect(
      await canvas.findByRole("button", { name: "Travel", pressed: true }),
    ).toBeVisible();
    await expect(error).not.toBeInTheDocument();
    await expect(args.loadBreakdownComparisons).toHaveBeenCalledTimes(2);
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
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
    await expect(canvas.queryByRole("button", { name: "Travel" })).toBeNull();
  },
};
