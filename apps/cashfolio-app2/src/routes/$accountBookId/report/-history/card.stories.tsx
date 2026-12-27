import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import type { LoadReportHistory } from "./card";

const overview = {
  ...deriveOverviewFromSelectedPeriodValue("2026"),
  periodDateRange: {
    from: "2026-01-01T00:00:00.000Z",
    to: "2026-03-27T00:00:00.000Z",
  },
};
const historyBatch = {
  revision: "example",
  referenceCurrency: "CHF",
  points: [
    {
      periodValue: "2026-01",
      periodLabel: "January 2026",
      periodEndDate: "2026-01-31",
      income: 2500,
      expenses: 1500,
      savings: 1000,
      cashFlow: 600,
      gainsLosses: 500,
      totalReturn: 1500,
      assets: 306000,
      liabilities: 63700,
      netWorth: 242300,
    },
    {
      periodValue: "2026-02",
      periodLabel: "February 2026",
      periodEndDate: "2026-02-28",
      income: 2500,
      expenses: 2800,
      savings: -300,
      cashFlow: -100,
      gainsLosses: -200,
      totalReturn: -500,
      assets: 306800,
      liabilities: 65000,
      netWorth: 241800,
    },
    {
      periodValue: "2026-03",
      periodLabel: "March 2026",
      periodEndDate: "2026-03-27",
      income: 3000,
      expenses: 1200,
      savings: 1800,
      cashFlow: 1600,
      gainsLosses: 1400,
      totalReturn: 3200,
      assets: 310000,
      liabilities: 65000,
      netWorth: 245000,
    },
  ],
};
const loadHistory: LoadReportHistory = async () => historyBatch;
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

export const YearToDate: Story = {
  args: { loadHistory: fn(loadHistory) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const selector = await canvas.findByLabelText("History Metric");
    await expect(selector).toHaveValue("Total Return");
    await expect(
      canvas.getByTestId("period-stat-card-totalReturn"),
    ).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(canvas.getByTestId("period-stat-card-netWorth"));
    await expect(selector).toHaveValue("Net Worth");
    await userEvent.click(selector);
    await userEvent.click(
      await screen.findByRole("option", { name: "Expenses" }),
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
export const Monthly: Story = {
  args: {
    overview: deriveOverviewFromSelectedPeriodValue("2026-02"),
    selectedPeriodValue: "2026-02",
    loadHistory: fn<LoadReportHistory>(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "History" })).toBeNull();
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).not.toHaveAttribute("aria-pressed");
    await expect(args.loadHistory).not.toHaveBeenCalled();
  },
};
export const NoCashAccounts: Story = {
  args: { overview: { ...overview, hasCashAccounts: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("period-stat-card-cashFlow"));
    await expect(
      canvas.getByText(
        "No accounts are included in cash flow for this account book.",
      ),
    ).toBeInTheDocument();
  },
};

const retryHistory = fn(loadHistory);
export const Retry: Story = {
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

function staleRetry(batch: typeof historyBatch): Story {
  const load = fn<LoadReportHistory>(async () => batch);
  return {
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

export const RetryAfterBookEdit = staleRetry({
  ...historyBatch,
  revision: "new-revision",
});

export const RetryAfterMonthRollover = staleRetry({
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
