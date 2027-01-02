import type { StoryObj } from "@storybook/react-vite";
import {
  enableRolling,
  monthlyHistory,
  selectGroceries,
} from "./card.story-helpers";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import {
  loadHistory,
  loadWithPriorMonths,
  loadWithStalePriorMonths,
  olderBook,
  overview,
} from "./card.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Lines",
  args: {
    ...reportPageStoryMeta.args,
    overview,
    selectedPeriodValue: "2026",
    loadHistory,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const OptionalLines: Story = {
  name: "Optional Lines Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: fn(loadHistory) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = await monthlyHistory(canvas);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = await card.findByRole("button", { name: "Lines" });
    await userEvent.click(trigger);
    const rolling = await body.findByRole("menuitemcheckbox", {
      name: "Rolling Average",
    });
    const cumulative = body.getByRole("menuitemcheckbox", {
      name: "Cumulative",
    });
    await expect(rolling).not.toBeChecked();
    await expect(cumulative).not.toBeChecked();
    await userEvent.click(cumulative);
    await expect(
      await card.findByText(/Cumulative .*4,200/),
    ).toBeInTheDocument();
    await userEvent.click(rolling);
    await expect(
      await card.findByText(/Rolling Average \(2 months\).*500/),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
    await selectGroceries(card);
    await expect(await card.findByText(/Cumulative .*600/)).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId("period-stat-card-netWorth"));
    await expect(card.queryByRole("button", { name: "Lines" })).toBeNull();
  },
};

const rollingHistory = fn(loadWithPriorMonths);
export const RollingLookback: Story = {
  name: "Rolling Lookback Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: olderBook, loadHistory: rollingHistory },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText("Total");
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    rollingHistory.mockImplementationOnce(async (request) => {
      await gate;
      return loadWithPriorMonths(request);
    });
    const trigger = history.getByRole("button", { name: "Lines" });
    const bounds = trigger.getBoundingClientRect();
    await enableRolling(canvasElement);
    try {
      await history.findByText(
        /Loading earlier periods for the rolling average/,
      );
      await expect(trigger).toBeEnabled();
      await expect(within(trigger).getByRole("progressbar")).toBeVisible();
      await expect(trigger.getBoundingClientRect().width).toBe(bounds.width);
      await expect(history.queryByText("Loading monthly history…")).toBeNull();
    } finally {
      release();
    }
    await history.findByText(/Rolling Average \(12 months\).*250/);
    await expect(within(trigger).queryByRole("progressbar")).toBeNull();
    await selectGroceries(history);
    await history.findByRole("group", { name: "Expenses / Food / Groceries" });
    // March is partial. Its 150 contributes to the total but not the average.
    await expect(history.getByText(/600/)).toBeVisible();
    await history.findByText(/Rolling Average \(12 months\).*100/);
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          scopedMetric: "expenses",
          expenseScope: "account:groceries",
          before: "2026-01",
          pageSize: 11,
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
    await enableRolling(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Reload Dashboard" }),
    ).toBeVisible();
    const history = await monthlyHistory(canvas);
    await expect(history.getByText("Total")).toBeVisible();
    await expect(
      history.queryByText(/Rolling Average \(12 months\)/),
    ).toBeNull();
  },
};
