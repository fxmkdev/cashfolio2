import type { LoadBreakdownComparisons } from "./-breakdown/-use-breakdown-comparisons";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { baseOverview } from "./-page-view.story-fixtures";
import { snapshot, loadAverages } from "./-breakdown.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/Breakdown Comparisons",
};
export default meta;
type Story = StoryObj<typeof meta>;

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
