import type { LoadBreakdownComparisons } from "./-breakdown/-use-breakdown-comparisons";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { baseOverview } from "./-page-view.story-fixtures";
import type { LoadBreakdownAverages } from "./-breakdown/-use-breakdown-averages";

const meta = { ...reportPageStoryMeta, title: "Screens/Report/Overview" };
export default meta;
type Story = StoryObj<typeof meta>;

const snapshot = {
  bookRevision: "example",
  referenceCurrency: baseOverview.referenceCurrency,
  periodDateRange: baseOverview.periodDateRange,
};

const loadAverages: LoadBreakdownAverages = async () => ({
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

export const PeriodBreakdownComparison: Story = {
  name: "Category Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: { ...baseOverview, minBookingDate: "2025-12-01" },
    loadBreakdownAverages: fn(loadAverages),
    loadBreakdownComparisons: fn<LoadBreakdownComparisons>(async ({ data }) => {
      const january = {
        periodValue: "2026-01",
        from: "2026-01-01",
        to: "2026-01-31",
      };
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
          from: periods[0].from,
          to: january.to,
          expense: {
            skipped: 0,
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
            ],
          },
          income: { skipped: 0, total: 0, rows: [] },
        },
      };
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByText("Monthly Average");
    await expect(canvas.getByTestId("period-breakdown-chart")).toBeVisible();
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await table.findByText("Travel");
    await table.findByText("+43.9%");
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
    const choose = async (name: string) => {
      await userEvent.click(
        canvas.getByRole("combobox", { name: "Compare With" }),
      );
      await userEvent.click(
        await within(canvasElement.ownerDocument.body).findByRole("option", {
          name,
        }),
      );
    };
    await choose("Historical Average");
    await table.findByText("-1,500.00");
    await userEvent.dblClick(row.getByText("1,500.00"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledTimes(2);
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    await table.findByText("Consulting");
    await expect(table.getByText("Historical Average")).toBeVisible();
    await choose("Off");
    await expect(table.queryByText("Change")).toBeNull();
    await expect(table.getByText("Monthly Average")).toBeVisible();
    await expect(args.loadBreakdownComparisons).toHaveBeenCalledTimes(2);
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
  },
};

export const BreakdownToggleSmoke: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const incomeOption = await canvas.findByRole("radio", { name: "Income" });
    await userEvent.click(incomeOption);
    await expect(incomeOption).toBeChecked();
    await expect(
      canvas.getByRole("heading", { name: "Income Breakdown" }),
    ).toBeInTheDocument();

    const breakdownChartTypeControl = await canvas.findByLabelText(
      "Breakdown Chart Type",
    );
    const barOption = within(breakdownChartTypeControl).getByRole("radio", {
      name: "Bar",
    });
    await userEvent.click(barOption);
    await expect(barOption).toBeChecked();
    await expect(
      within(breakdownChartTypeControl).getByRole("radio", {
        name: "Table",
      }),
    ).toBeInTheDocument();

    await expect(
      canvas.getByText("Top-level groups for income in the selected period"),
    ).toBeInTheDocument();

    const cashFlowOption = await canvas.findByRole("radio", {
      name: "Cash Flow",
    });
    await userEvent.click(cashFlowOption);
    await expect(cashFlowOption).toBeChecked();
    await expect(
      canvas.getByRole("heading", { name: "Cash Flow Breakdown" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "Top-level account groups included in cash flow in the selected period",
      ),
    ).toBeInTheDocument();
    await expect(
      within(breakdownChartTypeControl).queryByRole("radio", {
        name: "Donut",
      }),
    ).not.toBeInTheDocument();
    await expect(
      within(breakdownChartTypeControl).getByRole("radio", {
        name: "Bar",
      }),
    ).toBeChecked();
  },
  name: "Breakdown Toggle Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const BreakdownTableModeSmoke: Story = {
  args: {
    loadBreakdownAverages: fn(loadAverages),
    overview: {
      ...baseOverview,
      stats: { ...baseOverview.stats, income: 0 },
      incomeBreakdown: {
        ...baseOverview.incomeBreakdown,
        totalAmount: 0,
        items: [],
        hierarchy: [],
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    const breakdownChartTypeControl = await canvas.findByLabelText(
      "Breakdown Chart Type",
    );
    const tableOption = within(breakdownChartTypeControl).getByRole("radio", {
      name: "Table",
    });
    await expect(
      await canvas.findByText(/1 item was skipped because conversion/),
    ).toBeVisible();
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
    await userEvent.click(tableOption);
    await expect(tableOption).toBeChecked();
    const breakdownTable = canvas.getByTestId("period-breakdown-table");
    await expect(breakdownTable).toBeInTheDocument();
    await expect(
      await within(breakdownTable).findByText("Total"),
    ).toBeInTheDocument();
    await expect(
      canvas.queryByTestId("period-breakdown-chart"),
    ).not.toBeInTheDocument();
    const table = within(breakdownTable);
    await expect(await table.findByText("Monthly Average")).toBeInTheDocument();
    await expect(await table.findByText("Travel")).toBeInTheDocument();
    await expect(await table.findByText("430.50")).toBeInTheDocument();
    await expect(
      canvas.getByText(/1 item was skipped because conversion/),
    ).toBeVisible();
    await userEvent.hover(table.getByText("Monthly Average"));
    await expect(
      await canvas.findByText(
        /Mar 2025.*Feb 2026 \(12 complete months\)/,
        {},
        { timeout: 4000 },
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("radio", { name: "Income" }));
    await expect(await table.findByText("Consulting")).toBeInTheDocument();
    await expect(
      canvas.queryByText(/1 item was skipped because conversion/),
    ).not.toBeInTheDocument();
    await expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1);
    await userEvent.click(canvas.getByRole("radio", { name: "Cash Flow" }));
    await expect(table.queryByText("Monthly Average")).not.toBeInTheDocument();
  },
  name: "Breakdown Table Mode Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

const unvaluedGroceries = {
  id: "account:groceries",
  kind: "account" as const,
  name: "Groceries",
  parentId: undefined,
};

export const SignedBreakdownAmounts: Story = {
  name: "Signed Breakdown Amounts Interaction Test",
  args: {
    overview: {
      ...baseOverview,
      stats: { ...baseOverview.stats, expenses: -20 },
      expenseBreakdown: {
        ...baseOverview.expenseBreakdown,
        items: [],
        hierarchy: [],
        totalAmount: 0,
        unvaluedRows: [unvaluedGroceries],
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
    loadBreakdownAverages: async () => ({
      ...snapshot,
      averages: {
        count: 2,
        ranges: [
          { from: "2026-01-01T00:00:00.000Z", to: snapshot.periodDateRange.to },
        ],
        income: { total: 0, skipped: 0, rows: [] },
        expense: {
          total: 35,
          skipped: 0,
          rows: [
            { ...unvaluedGroceries, average: 30 },
            {
              id: "account:refund",
              kind: "account",
              name: "Refund",
              parentId: undefined,
              average: -10,
            },
            {
              id: "account:travel",
              kind: "account",
              name: "Travel",
              parentId: undefined,
              average: 15,
            },
          ],
        },
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const control = within(
      await canvas.findByLabelText("Breakdown Chart Type"),
    );
    await userEvent.click(control.getByRole("radio", { name: "Table" }));
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await expect(await table.findByText("Travel")).toBeVisible();
    await expect(table.getByText("Refund")).toBeVisible();
    await expect(table.getAllByText("-20.00")).toHaveLength(2);
    await expect(table.getByText("0.00")).toBeVisible();
    await expect(table.getByText("-10.00")).toBeVisible();
    await expect(table.getByText("Groceries")).toBeVisible();
    await expect(table.getByText("—")).toBeVisible();
    await expect(table.getByText("30.00")).toBeVisible();
    await expect(table.getByText("35.00")).toBeVisible();
  },
  tags: ["regression", "!autodocs"],
};

export const BreakdownWithoutCompleteMonths: Story = {
  name: "Breakdown Without Complete Months Interaction Test",
  args: {
    overview: { ...baseOverview, minBookingDate: "2026-02-10T00:00:00.000Z" },
    loadBreakdownAverages: async () => ({ ...snapshot, averages: null }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const control = within(
      await canvas.findByLabelText("Breakdown Chart Type"),
    );
    await userEvent.click(control.getByRole("radio", { name: "Table" }));
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await expect(await table.findByText("Monthly Average")).toBeInTheDocument();
    await expect((await table.findAllByText("—")).length).toBeGreaterThan(1);
  },
  tags: ["regression", "!autodocs"],
};

const retryAverages = fn<LoadBreakdownAverages>(async (args) => ({
  ...(await loadAverages(args)),
  bookRevision: "new-revision",
}));
export const BreakdownStaleAfterRetry: Story = {
  args: { loadBreakdownAverages: retryAverages },
  beforeEach: () => {
    retryAverages.mockRejectedValueOnce(new Error("Offline"));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const control = within(
      await canvas.findByLabelText("Breakdown Chart Type"),
    );
    await userEvent.click(control.getByRole("radio", { name: "Table" }));
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await expect(await table.findByText("Housing")).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "Retry" }));
    await expect(
      await canvas.findByRole("button", { name: "Reload Report" }),
    ).toBeVisible();
    await expect(table.getByText("Housing")).toBeInTheDocument();
    await expect(table.queryByText("Travel")).not.toBeInTheDocument();
  },
  name: "Breakdown Stale After Retry Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const BreakdownTableDoubleClickSmoke: Story = {
  args: {
    onBreakdownAccountDoubleClick: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    const breakdownChartTypeControl = await canvas.findByLabelText(
      "Breakdown Chart Type",
    );
    await userEvent.click(
      within(breakdownChartTypeControl).getByRole("radio", {
        name: "Table",
      }),
    );

    await userEvent.dblClick(canvas.getByText("Housing"));
    await expect(args.onBreakdownAccountDoubleClick).not.toHaveBeenCalled();

    await userEvent.dblClick(canvas.getByText("Subscriptions"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "account-subscriptions",
    );
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledTimes(1);

    await userEvent.dblClick(canvas.getByText("Total"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledTimes(1);
  },
  name: "Breakdown Table Double Click Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};
