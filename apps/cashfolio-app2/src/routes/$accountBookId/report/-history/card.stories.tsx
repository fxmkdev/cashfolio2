import type { StoryObj } from "@storybook/react-vite";
import { monthlyHistory, selectGroceries } from "./card.story-helpers";
import { useState } from "react";
import { Box } from "@mantine/core";
import { ReportPageView, type ReportPageViewProps } from "../-page-view";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import type { LoadReportHistory } from "./use-report-history";
import {
  december,
  historyBatch,
  loadHistory,
  loadWithDecember,
  loadWithPriorMonths,
  loadWithStalePriorMonths,
  olderBook,
  overview,
  yearToDate,
} from "./card.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/History",
  args: {
    ...reportPageStoryMeta.args,
    overview,
    selectedPeriodValue: "2026",
    loadHistory,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const YearToDate: Story = {
  name: "Year to Date Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: fn(loadHistory) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const selector = await canvas.findByLabelText("Metric");
    await expect(selector).toHaveValue("Total Return");
    await expect(
      canvas.getByTestId("period-stat-card-totalReturn"),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(canvas.getByTestId("period-stat-card-netWorth"));
    await expect(selector).toHaveValue("Net Worth");
    await userEvent.click(selector);
    await userEvent.click(
      await canvas.findByRole("option", {
        name: "Expenses",
      }),
    );
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      canvas.getByTestId("period-stat-card-netWorth"),
    ).toHaveAttribute("aria-pressed", "false");
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
  },
};
export const Groceries: Story = {
  name: "Groceries Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: fn(loadHistory) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    const selector = await selectGroceries(history);
    await expect(
      await history.findByRole("group", {
        name: "Expenses / Food / Groceries",
      }),
    ).toBeVisible();
    await expect(selector).toHaveValue("Groceries");
    await expect(history.queryByText("Expenses / Food / Groceries")).toBeNull();
    await expect(
      history.getByText("Monthly Average (2 complete months)"),
    ).toBeVisible();
    await expect(history.getByText(/600\.00/)).toBeVisible();
    await expect(history.getByText(/225\.00/)).toBeVisible();
    await expect(args.loadHistory).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          scopedMetric: "expenses",
          expenseScope: "account:groceries",
          pageSize: 3,
        }),
      }),
    );
    await userEvent.click(canvas.getByTestId("period-stat-card-expenses"));
    await expect(selector).toHaveValue("Expenses");
    await expect(
      history.getByRole("group", { name: "Expenses" }),
    ).toBeVisible();
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};

export const TrailingAverage: Story = {
  name: "Trailing Average Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: olderBook, loadHistory: fn(loadWithPriorMonths) },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText("Monthly Average (Last 12 Complete Months)");
    await expect(history.getByText(/250\.00/)).toBeVisible();
    await selectGroceries(history);
    await history.findByRole("group", { name: "Expenses / Food / Groceries" });
    // March is partial. Its 150 contributes to the total but not the average.
    await expect(history.getByText(/600\.00/)).toBeVisible();
    await expect(history.getByText(/100\.00/)).toBeVisible();
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          scopedMetric: "expenses",
          expenseScope: "account:groceries",
          before: "2026-01",
          pageSize: 10,
        }),
      }),
    );
  },
};

export const StaleEarlierMonths: Story = {
  name: "Stale Earlier Months Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: olderBook, loadHistory: loadWithStalePriorMonths },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Reload Report" }),
    ).toBeVisible();
    await expect(
      canvas.queryByText("Monthly Average (2 complete months)"),
    ).toBeNull();
  },
};

export const MismatchedScope: Story = {
  name: "Mismatched Scope Interaction Test",
  tags: ["regression", "!autodocs"],
  // Simulate the server returning totals for a requested category.
  args: { loadHistory: async () => historyBatch },
  play: async ({ canvasElement }) => {
    const card = await within(canvasElement).findByRole("region", {
      name: "Monthly History",
    });
    const history = within(card);
    await history.findByText("Total");
    await selectGroceries(history);
    await expect(
      await history.findByRole("button", { name: "Reload Report" }),
    ).toBeVisible();
    await expect(history.queryByText("Total")).toBeNull();
    await expect(card.querySelector("canvas")).toBeNull();
  },
};

function YearNavigation(props: ReportPageViewProps) {
  const [year, setYear] = useState("2026");
  return (
    <ReportPageView
      {...props}
      overview={year === "2026" ? yearToDate : december}
      selectedPeriodValue={year}
      onPeriodChange={setYear}
    />
  );
}

function changeYear(available: boolean): Story {
  return {
    name: available
      ? "Preserve Category Interaction Test"
      : "Missing Category Interaction Test",
    tags: ["regression", "!autodocs"],
    args: { loadHistory: fn(loadWithDecember(available)) },
    render: (args) => <YearNavigation {...args} />,
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement);
      const history = await monthlyHistory(canvas);
      await history.findByText("Total");
      const selector = await selectGroceries(history);
      await history.findByRole("group", {
        name: "Expenses / Food / Groceries",
      });
      await expect(
        history.getByText("Monthly Average (3 complete months)"),
      ).toBeVisible();
      await expect(
        history.getByText(available ? /300\.00/ : /150\.00/),
      ).toBeVisible();
      await userEvent.click(
        canvas.getByRole("button", { name: "Previous Period" }),
      );
      await expect(
        await history.findByText("Monthly Average (1 complete month)"),
      ).toBeVisible();
      await expect(selector).toHaveValue(available ? "Groceries" : "Expenses");
      await expect(args.loadHistory).toHaveBeenCalledTimes(available ? 6 : 5);
      if (!available) {
        await expect(
          await history.findByText(/That selection is unavailable/),
        ).toBeVisible();
        await userEvent.click(
          canvas.getByRole("button", { name: "Next Period" }),
        );
        await history.findByText("Monthly Average (3 complete months)");
        await userEvent.click(
          canvas.getByRole("button", { name: "Previous Period" }),
        );
        await history.findByText("Monthly Average (1 complete month)");
        await expect(
          history.queryByText(/That selection is unavailable/),
        ).toBeNull();
      }
    },
  };
}
export const PreserveCategory = changeYear(true);
export const MissingCategory = changeYear(false);

export const GermanMobile: Story = {
  name: "German Mobile Interaction Test",
  tags: ["regression", "!autodocs"],
  globals: { language: "de", locale: "en-CH" },
  render: (args) => (
    <Box maw={390}>
      <ReportPageView {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByRole("region", {
      name: "Monatlicher Verlauf",
    });
    const history = within(card);
    await history.findByText("Gesamt");
    await selectGroceries(history, "Kennzahl");
    await expect(
      await history.findByRole("group", {
        name: "Ausgaben / Food / Groceries",
      }),
    ).toBeVisible();
    await expect(
      history.getByText("Monatsdurchschnitt (2 vollständige Monate)"),
    ).toBeVisible();
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
  },
};
export const Monthly: Story = {
  name: "Monthly Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2026-02"),
      minBookingDate: "2025-12-01",
    },
    selectedPeriodValue: "2026-02",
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
export const MonthlyAverageFailure: Story = {
  name: "Monthly Comparison Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: deriveOverviewFromSelectedPeriodValue("2026-02"),
    selectedPeriodValue: "2026-02",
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

export const NoCashAccounts: Story = {
  name: "No Cash Accounts Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: { ...overview, hasCashAccounts: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("period-stat-card-cashFlow"));
    await expect(
      canvas.getByText(
        "No accounts are included in cash flow for this account book.",
      ),
    ).toBeInTheDocument();

    const selector = canvas.getByRole("textbox", { name: "Metric" });
    selector.scrollIntoView({ block: "center" });
    await userEvent.click(selector);
    const expenses = await canvas.findByRole("option", { name: "Expenses" });
    // A direct DOM click would succeed even if the short card clipped the menu.
    await waitFor(() => {
      const { x, y, width, height } = expenses.getBoundingClientRect();
      const hit = canvasElement.ownerDocument.elementFromPoint(
        x + width / 2,
        y + height / 2,
      );
      expect(expenses.contains(hit)).toBe(true);
    });
    await userEvent.click(expenses);
    await expect(selector).toHaveValue("Expenses");
  },
};

const retryHistory = fn(loadHistory);
export const Retry: Story = {
  name: "Retry Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: retryHistory },
  beforeEach: () => {
    retryHistory.mockRejectedValueOnce(new Error("Offline"));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByRole("region", { name: "Monthly History" });
    const retry = await within(card).findByRole("button", { name: "Retry" });
    await expect(
      canvas.getByTestId("period-analysis-section"),
    ).toBeInTheDocument();
    await userEvent.click(retry);
    await waitFor(() =>
      expect(card.querySelector("canvas")).toBeInTheDocument(),
    );
    await expect(within(card).queryByRole("alert")).toBeNull();
  },
};

function staleRetry(reason: string, batch: typeof historyBatch): Story {
  const load = fn<LoadReportHistory>(async () => batch);
  return {
    name: `Retry After ${reason} Interaction Test`,
    tags: ["regression", "!autodocs"],
    args: { loadHistory: load },
    beforeEach: () => {
      load.mockRejectedValueOnce(new Error("Offline"));
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      const card = await canvas.findByRole("region", {
        name: "Monthly History",
      });
      await userEvent.click(
        await within(card).findByRole("button", { name: "Retry" }),
      );
      await expect(
        await within(card).findByRole("button", { name: "Reload Report" }),
      ).toBeVisible();
      await expect(within(card).getByRole("alert")).toHaveTextContent(
        "Monthly history no longer matches this report.",
      );
      await expect(card.querySelector("canvas")).toBeNull();
    },
  };
}

export const RetryAfterBookEdit = staleRetry("Book Edit", {
  ...historyBatch,
  revision: "new-revision",
});

export const RetryAfterMonthRollover = staleRetry("Month Rollover", {
  ...historyBatch,
  points: [
    ...historyBatch.points.slice(1),
    {
      ...historyBatch.points[2],
      periodValue: "2026-04",
      periodLabel: "April 2026",
      periodEndDate: "2026-04-01",
    },
  ],
});

export const RetryAfterScopedResponse = staleRetry("Scoped Response", {
  ...historyBatch,
  scopeSelection: {
    ...historyBatch.scopeSelection,
    expenses: "account:groceries",
  },
});
