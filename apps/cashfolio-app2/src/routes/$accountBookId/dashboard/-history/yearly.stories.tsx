import { ResourceLimitError } from "@/shared/resources/resource-error";
import type { StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import { ReportPageView } from "../-page-view";
import { expect, fn, userEvent, within } from "storybook/test";
import {
  chooseComparison,
  reportPageStoryMeta,
} from "../-page-view.story-meta";
import {
  enableRolling,
  expectActiveRange,
  monthlyHistory,
  selectGroceries,
} from "./card.story-helpers";
import {
  historyBatch,
  loadWithPriorMonths,
  olderBook,
} from "./card.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Yearly",
  args: {
    ...reportPageStoryMeta.args,
    overview: olderBook,
    selectedPeriodValue: "2026",
    loadHistory: loadWithPriorMonths,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const Yearly: Story = {
  name: "Yearly Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: fn(loadWithPriorMonths) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    const selector = await selectGroceries(history);
    await history.findByText(/600/);
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await expect(expenses).toHaveTextContent(/4,300.*358\.3%/);
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          granularity: "year",
          scopedMetric: "expenses",
        }),
      }),
    );
    await userEvent.click(history.getByText("Yearly"));
    await history.findByText("Previous Period");
    await expect(selector).toHaveValue("Groceries");
    await expect(expenses).toHaveTextContent(/4,300.*358\.3%/);
    await expect(history.getByText(/600/)).toBeVisible();
    await expect(history.getByText(/100.*\+20%/)).toBeVisible();
    await expect(history.queryByText(/Average/)).toBeNull();
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          granularity: "year",
          comparisonPeriod: "2026",
          pageSize: 3,
          scopedMetric: "expenses",
          expenseScope: "account:groceries",
        }),
      }),
    );
    await userEvent.click(history.getByText("Monthly"));
    await history.findByText(/100.*\+20%/);
    await expect(selector).toHaveValue("Groceries");
  },
};

const sharedLoad = fn(loadWithPriorMonths);
export const SharedComparisons: Story = {
  name: "Shared Comparisons Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: sharedLoad },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    await userEvent.click(history.getByText("Yearly"));
    await history.findByText("Total");
    for (const name of ["Historical Average", "No Comparison"] as const) {
      await chooseComparison(canvasElement, name);
      if (name === "Historical Average")
        await history.findByText(/Average \(3 Years\)/);
      else await expect(history.queryByText("Change")).toBeNull();
      await expect(history.queryByText("Previous Year")).toBeNull();
      await expectActiveRange(history, "3Y");
      await expect(
        canvas
          .getByTestId("period-stat-card-expenses")
          .textContent?.includes("%"),
      ).toBe(name !== "No Comparison");
    }
    await expect(
      sharedLoad.mock.calls.filter(
        ([request]) => request.data.comparisonPeriod,
      ),
    ).toHaveLength(1);
    await userEvent.click(history.getByText("Monthly"));
    await expectActiveRange(history, "Report");
  },
};

export const YearlyBalance: Story = {
  name: "Yearly Balance Interaction Test",
  tags: ["regression", "!autodocs"],
  render: (args) => (
    <Box maw={390}>
      <ReportPageView {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await userEvent.click(canvas.getByTestId("period-stat-card-netWorth"));
    await userEvent.click(history.getByText("Yearly"));
    await userEvent.click(canvas.getByRole("button", { name: "View" }));
    await canvas.findByRole("button", { name: "Compare With" });
    await chooseComparison(canvasElement, "Previous Period");
    await history.findByText("Previous Period");
    await expect(history.getByText("Closing Balance")).toBeVisible();
    await expect(history.queryByText(/Average/)).toBeNull();
    const card = canvas.getByRole("region", { name: "Yearly History" });
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
  },
};

export const IndependentAverage: Story = {
  name: "Yearly During Rolling Average Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async (request) => {
      if (request.data.before === "2026-01")
        throw new Error("Monthly average unavailable");
      return loadWithPriorMonths(request);
    },
  },
  play: async ({ canvasElement }) => {
    const history = await monthlyHistory(within(canvasElement));
    await enableRolling(canvasElement);
    await history.findByRole("button", { name: "Retry" });
    await userEvent.click(history.getByText("Yearly"));
    await chooseComparison(canvasElement, "Historical Average");
    await history.findByText(/Average \(3 Years\)/);
    await selectGroceries(history);
    await expect(await history.findByText(/200.*\+50%/)).toBeVisible();
    await expect(history.queryByRole("alert")).toBeNull();
  },
};

const openingMonth = {
  ...olderBook,
  periodDateRange: { from: "2026-03-01", to: "2026-03-27" },
  minBookingDate: "2026-03-28",
};
export const BeforeBookStart: Story = {
  name: "Before Book Start Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: openingMonth,
    loadHistory: fn(async () => ({
      ...historyBatch,
      points: historyBatch.points.slice(-1),
    })),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    const empty = "No history is available for this year.";
    await expect(await history.findByText(empty)).toBeVisible();
    await userEvent.click(history.getByText("Yearly"));
    await expect(history.getByText(empty)).toBeVisible();
    await userEvent.click(canvas.getByTestId("period-stat-card-netWorth"));
    await expect(history.getByText(empty)).toBeVisible();
    await expect(history.queryByText("Closing Balance")).toBeNull();
    await expect(args.loadHistory).not.toHaveBeenCalled();
  },
};

export const FirstDayOfYear: Story = {
  name: "First UTC Day Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "ytd",
    overview: {
      ...olderBook,
      selectedPeriodValue: "ytd",
      selectedPeriodSpecifier: "ytd",
      periodDateRange: { from: "2026-01-01", to: "2025-12-31" },
      maxDate: "2026-01-01",
    },
    loadHistory: fn(loadWithPriorMonths),
    onPeriodChange: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("No completed days yet"),
    ).toBeVisible();
    await expect(canvas.queryByTestId("period-stat-card-netWorth")).toBeNull();
    await expect(args.loadHistory).not.toHaveBeenCalled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(args.onPeriodChange).toHaveBeenCalledWith("2025");
  },
};

export const StaleScopeComparison: Story = {
  name: "Keep Actuals Across a Price Publication",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async (request) => {
      const batch = await loadWithPriorMonths(request);
      const changed =
        request.data.comparisonPeriod && request.data.expenseScope;
      return {
        ...batch,
        freshness: {
          utcDay: "2026-03-28",
          userId: "user",
          revision: batch.revision,
          validUntil: 0,
          publication: changed ? "2026-03-27" : "2026-03-26",
        },
      };
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await selectGroceries(history);
    await history.findByText(/600/);
    await chooseComparison(canvasElement, "Previous Period");
    await history.findByRole("button", { name: "Reload Dashboard" });
    await expect(history.queryByText("Change")).toBeNull();
    await expect(history.getByText(/600/)).toBeVisible();
    await userEvent.click(history.getByText("Yearly"));
    await expect(history.getByText(/600/)).toBeVisible();
    await expect(
      history.getByRole("button", { name: "Reload Dashboard" }),
    ).toBeVisible();
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveTextContent(/358\.3%/);
  },
};

export const ScopedPublicationChange: Story = {
  name: "Reject a Newer Scope and Comparison Together",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async (request) => {
      const batch = await loadWithPriorMonths(request);
      return {
        ...batch,
        freshness: {
          utcDay: "2026-03-28",
          userId: "user",
          revision: batch.revision,
          validUntil: 0,
          publication: request.data.expenseScope ? "2026-03-27" : "2026-03-26",
        },
      };
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await chooseComparison(canvasElement, "Previous Period");
    await history.findByText("Change");
    await selectGroceries(history);
    await history.findByRole("button", { name: "Reload Dashboard" });
    await expect(history.queryByText("Change")).toBeNull();
    await expect(history.queryByText("Total")).toBeNull();
    await expect(history.queryByRole("button", { name: "Lines" })).toBeNull();
    await userEvent.click(history.getByText("Yearly"));
    await expect(history.queryByText(/600/)).toBeNull();
    await expect(history.queryByText("Change")).toBeNull();
    await expect(
      history.getByRole("button", { name: "Reload Dashboard" }),
    ).toBeVisible();
  },
};

export const ScopedComparisonConflict: Story = {
  name: "Reload a Conflicting Scoped Comparison",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async (request) => {
      if (request.data.expenseScope && request.data.comparisonPeriod)
        throw new ResourceLimitError(
          "edited",
          409,
          0,
          "history_revision_changed",
        );
      return loadWithPriorMonths(request);
    },
  },
  play: async ({ canvasElement }) => {
    const history = await monthlyHistory(within(canvasElement));
    await selectGroceries(history);
    await history.findByText(/600/);
    await chooseComparison(canvasElement, "Previous Period");
    await history.findByRole("button", { name: "Reload Dashboard" });
    await expect(history.queryByRole("button", { name: "Retry" })).toBeNull();
    await expect(history.queryByText("Change")).toBeNull();
    await expect(history.getByText(/600/)).toBeVisible();
  },
};
