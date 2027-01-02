import type { StoryObj } from "@storybook/react-vite";
import {
  expectActiveRange,
  openMetricEditor,
  monthlyHistory,
  selectGroceries,
} from "./card.story-helpers";
import { useState } from "react";
import { Box } from "@mantine/core";
import { ReportPageView, type ReportPageViewProps } from "../-page-view";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import type { LoadReportHistory } from "./use-report-history";
import {
  december,
  historyBatch,
  loadHistory,
  loadWithDecember,
  overview,
  yearToDate,
} from "./card.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History",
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
    const netWorth = canvas.getByTestId("period-stat-card-netWorth");
    const body = within(canvasElement.ownerDocument.body);
    await expect(within(netWorth).getByTestId("stat-value")).toHaveTextContent(
      /245K$/,
    );
    await userEvent.pointer([
      { keys: "[TouchA>]", target: netWorth },
      { keys: "[/TouchA]" },
    ]);
    await expect(selector).toHaveValue("Net Worth");
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      "245,000.00",
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("tooltip")).toBeNull());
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
    await expect(history.queryByText(/Average/)).toBeNull();
    await expect(history.getByText(/600/)).toBeVisible();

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
      await history.findByRole("button", { name: "Reload Dashboard" }),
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
      await expect(history.getByText(/600/)).toBeVisible();
      await userEvent.click(
        canvas.getByRole("button", { name: "Previous Period" }),
      );
      await history.findByRole("group", {
        name: available ? "Expenses / Food / Groceries" : "Expenses",
      });
      await history.findByRole("combobox", { name: "Explore Period" });
      await expect(selector).toHaveValue(available ? "Groceries" : "Expenses");
      await expect(args.loadHistory).toHaveBeenCalledTimes(available ? 4 : 3);
      if (!available) {
        await expect(
          await history.findByText(/That selection is unavailable/),
        ).toBeVisible();
        await userEvent.click(
          canvas.getByRole("button", { name: "Next Period" }),
        );
        await history.findByRole("combobox", { name: "Explore Period" });
        await userEvent.click(
          canvas.getByRole("button", { name: "Previous Period" }),
        );
        await history.findByRole("combobox", { name: "Explore Period" });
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
      history.queryByText(/Gleitender Monatsdurchschnitt/),
    ).toBeNull();
    await userEvent.click(history.getByRole("button", { name: "Linien" }));
    const menu = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await menu.findByRole("menuitemcheckbox", {
        name: "Gleitender Durchschnitt",
      }),
    );
    await userEvent.click(
      menu.getByRole("menuitemcheckbox", { name: "Kumuliert" }),
    );
    await userEvent.keyboard("{Escape}");
    await expect(
      await history.findByText(/Kumuliert .*600/),
    ).toBeInTheDocument();
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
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
        await within(card).findByRole("button", { name: "Reload Dashboard" }),
      ).toBeVisible();
      await expect(within(card).getByRole("alert")).toHaveTextContent(
        "Monthly history no longer matches the dashboard.",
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

export const SoleReportPreset: Story = {
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...overview,
      minBookingDate: "2026-01-01",
      maxDate: "2026-03-28",
    },
  },
  play: async ({ canvasElement }) => {
    const card = await monthlyHistory(within(canvasElement));
    await expectActiveRange(card, "Report");
    const picker = card.getByRole("combobox", { name: "Explore Period" });
    const periods = () => within(picker).getAllByRole("option");
    await expect(periods()).toHaveLength(4);
    await userEvent.click(card.getByRole("button", { name: "Zoom In" }));
    await waitFor(() => expect(periods()).toHaveLength(3));
    await userEvent.click(card.getByRole("button", { name: "Report" }));
    await waitFor(() => expect(periods()).toHaveLength(4));
    await expectActiveRange(card, "Report");
  },
};

export const MissingComparisonCategory: Story = {
  name: "Unavailable Comparison Series",
  args: { loadHistory: loadWithDecember(false) },
  render: (args) => <YearNavigation {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await monthlyHistory(canvas);
    await selectGroceries(card);
    const { editor } = await openMetricEditor(canvasElement);
    await userEvent.click(editor.getByRole("textbox", { name: "Series 2" }));
    await userEvent.click(
      await editor.findByRole("option", { name: "Expenses" }),
    );
    await userEvent.click(editor.getByRole("button", { name: "Apply" }));
    await expect(await card.findByText(/600/)).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Previous Period" }),
    );
    await expect(
      await card.findByText("Unavailable for this period"),
    ).toBeVisible();
    await expect(card.getByText(/Expenses \/ Food \/ Groceries/)).toBeVisible();
    await expect(card.queryByText(/Showing the total/)).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Next Period" }));
    await expect(await card.findByText(/600/)).toBeVisible();
    await expect(card.queryByText("Unavailable for this period")).toBeNull();
    await userEvent.click(card.getByRole("button", { name: "Stop Comparing" }));
    await expect(
      await card.findByRole("textbox", { name: "Metric" }),
    ).toHaveValue("Groceries");
  },
};
