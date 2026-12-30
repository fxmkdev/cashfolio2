import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "./-page-view.story-fixtures";
import { historyBatch } from "./-history/card.story-fixtures";
import type { LoadReportHistory } from "./-history/use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/Comparisons",
  args: {
    ...reportPageStoryMeta.args,
    overview: deriveOverviewFromSelectedPeriodValue("2026-02"),
    selectedPeriodValue: "2026-02",
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Monthly: Story = {
  name: "Monthly Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2026-02"),
      minBookingDate: "2025-12-01",
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) => ({
      ...historyBatch,
      points:
        data.pageSize === 1
          ? [historyBatch.points[0]]
          : [
              {
                ...historyBatch.points[0],
                periodValue: "2025-12",
                periodEndDate: "2025-12-31",
                expenses: 2500,
              },
              historyBatch.points[0],
            ],
    })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "History" })).toBeNull();
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).not.toHaveAttribute("aria-pressed");
    const compare = canvas.getByRole("combobox", { name: "Compare With" });
    const choose = async (name: string) => {
      await userEvent.click(compare);
      await userEvent.click(
        await within(canvasElement.ownerDocument.body).findByRole("option", {
          name,
        }),
      );
    };
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await expect(compare).toHaveValue("Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          comparisonPeriod: "2026-02",
          granularity: "month",
          pageSize: 1,
        }),
      }),
    );
    await choose("Historical Average");
    await canvas.findByText("Average (2 Months)");
    await expect(expenses).toHaveTextContent("175%");
    await expect(
      canvas.getByTestId("period-stat-card-savings"),
    ).toHaveTextContent("Savings Rate");
    await choose("Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await choose("Off");
    await expect(expenses).not.toHaveTextContent("%");
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};
export const IncompletePreviousMonth: Story = {
  name: "Incomplete Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...meta.args.overview,
      skippedBookingsCount: 0,
      stats: { ...meta.args.overview.stats, expenses: 100 },
    },
    loadHistory: async () => ({
      ...historyBatch,
      points: [
        {
          ...historyBatch.points[0],
          expenses: 50,
          incomplete: { flows: true, balances: false },
        },
      ],
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const warning = await canvas.findByTestId(
      "period-skipped-valuations-warning",
    );
    await expect(warning).toHaveTextContent(
      "Some comparison values are incomplete",
    );
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveTextContent("+CHF 50.00 (+100%)");
    await userEvent.click(
      canvas.getByRole("combobox", { name: "Compare With" }),
    );
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", {
        name: "Off",
      }),
    );
    await expect(warning).not.toBeInTheDocument();
  },
};

export const MonthlyAverageFailure: Story = {
  name: "Monthly Comparison Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async ({ data }) => {
      if (data.pageSize > 1) throw new Error("Average unavailable");
      return { ...historyBatch, points: [historyBatch.points[0]] };
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const compare = canvas.getByRole("combobox", { name: "Compare With" });
    const body = within(canvasElement.ownerDocument.body);
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await userEvent.click(compare);
    await userEvent.click(
      await body.findByRole("option", { name: "Historical Average" }),
    );
    await canvas.findByRole("button", { name: "Retry" });
    await expect(expenses).not.toHaveTextContent("%");
    await expect(within(expenses).getByTestId("stat-value")).toBeVisible();
    await userEvent.click(compare);
    await userEvent.click(
      await body.findByRole("option", { name: "Previous Period" }),
    );
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await expect(canvas.queryByRole("button", { name: "Retry" })).toBeNull();
  },
};

export const SinglePriorMonth: Story = {
  name: "Single Prior Month Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: { ...meta.args.overview, minBookingDate: "2026-01-01" },
    loadHistory: fn<LoadReportHistory>(async () => ({
      ...historyBatch,
      points: [historyBatch.points[0]],
    })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await userEvent.click(
      canvas.getByRole("combobox", { name: "Compare With" }),
    );
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", {
        name: "Historical Average",
      }),
    );
    await canvas.findByText(
      "An average needs at least two comparable periods.",
    );
    await expect(expenses).toHaveTextContent("—");
    await expect(
      canvas.getByTestId("period-stat-card-netWorth"),
    ).toHaveTextContent("1.1%");
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
  },
};

export const MismatchedComparison: Story = {
  name: "Reject Scoped Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async () => ({
      ...historyBatch,
      points: [historyBatch.points[0]],
      scopeSelection: {
        ...historyBatch.scopeSelection,
        expenses: "account:groceries",
      },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole("button", { name: "Reload Report" });
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).not.toHaveTextContent("%");
    await expect(
      canvas.getByText("Comparison data no longer matches this report."),
    ).toHaveAttribute("role", "alert");
  },
};
