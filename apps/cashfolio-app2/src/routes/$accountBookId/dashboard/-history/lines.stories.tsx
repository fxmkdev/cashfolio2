import { annualFixture } from "./annual-history.test-support";
import type { LoadReportHistory } from "./use-report-history";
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
  monthlyActuals,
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

function deferLoad() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

const rollingHistory = fn(loadWithPriorMonths);
export const RollingLookback: Story = {
  name: "Rolling Lookback Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: olderBook, loadHistory: rollingHistory },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText("Total");
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
    const { pending, release } = deferLoad();
    rollingHistory.mockImplementationOnce(async (request) => {
      await pending;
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

const annual = annualFixture();
const loadMonths: LoadReportHistory = async ({ data }) => {
  if (data.granularity === "year") return annual.batch;
  const months = monthlyActuals(data);
  return {
    ...months,
    points: months.points.map((point) => ({
      ...point,
      periodStartDate: point.periodValue + "-01",
    })),
  };
};
const lineRequests = fn(loadMonths);

export const OverlappingLines: Story = {
  tags: ["regression", "!autodocs"],
  args: {
    overview: annual.overview,
    selectedPeriodValue: annual.overview.selectedPeriodValue,
    loadHistory: lineRequests,
    historyNavigation: {
      open: fn(),
      restore: {
        view: { metric: "totalReturn", scope: "total" },
        yearly: false,
        lookback: "6M",
        period: "2025-12",
        offset: null,
      },
    },
  },
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await card.findByRole("combobox", { name: "Explore Period" });
    const trigger = card.getByRole("button", { name: "Lines" });
    const status = card.getByTestId("history-lines-status");
    await expect(status).toHaveAttribute("aria-live", "polite");
    await expect(status).toBeEmptyDOMElement();
    // July–December needs both the previous eleven months and the January–June prefix.
    const rolling = deferLoad();
    const cumulative = deferLoad();
    lineRequests
      .mockImplementationOnce(async (request) => {
        await rolling.pending;
        return loadMonths(request);
      })
      .mockImplementationOnce(async (request) => {
        await cumulative.pending;
        return loadMonths(request);
      });
    try {
      await userEvent.click(trigger);
      await userEvent.click(
        await card.findByRole("menuitemcheckbox", { name: "Rolling Average" }),
      );
      await expect(status).toHaveTextContent("rolling average");
      await userEvent.click(
        card.getByRole("menuitemcheckbox", { name: "Cumulative" }),
      );
      await expect(status).toHaveTextContent(
        /rolling average.*cumulative line/,
      );
      cumulative.release();
      await waitFor(() =>
        expect(status).not.toHaveTextContent("cumulative line"),
      );
      await expect(status).toHaveTextContent("rolling average");
      await expect(within(trigger).getByRole("progressbar")).toBeVisible();
    } finally {
      cumulative.release();
      rolling.release();
    }
    await waitFor(() => expect(status).toBeEmptyDOMElement());
    await expect(status).toBeInTheDocument();
    await expect(within(trigger).queryByRole("progressbar")).toBeNull();
    await expect(card.queryByRole("alert")).toBeNull();
    await userEvent.keyboard("{Escape}");
  },
};
