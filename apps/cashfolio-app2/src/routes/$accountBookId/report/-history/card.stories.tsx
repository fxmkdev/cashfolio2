import type { StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Box } from "@mantine/core";
import { ReportPageView, type ReportPageViewProps } from "../-page-view";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import type { LoadReportHistory } from "./use-report-history";
import type { ReportHistoryBatch } from "./monthly-history";

const overview = {
  ...deriveOverviewFromSelectedPeriodValue("2026"),
  historyScopeTotals: {
    expenses: { "account:groceries": 600, "group:food": 600 },
    cashFlow: {},
    income: {},
  },
  periodDateRange: {
    from: "2026-01-01T00:00:00.000Z",
    to: "2026-03-27T00:00:00.000Z",
  },
};
const historyBatch: ReportHistoryBatch = {
  scopeSelection: {
    income: "total",
    expenses: "total",
    cashFlow: "total",
    gainsLosses: "total",
    netWorth: "total",
  },
  scopeOptions: {
    income: [],
    cashFlow: [],
    netWorth: [],
    gainsLosses: [],
    expenses: [
      { value: "group:food", kind: "group", label: "Food" },
      {
        value: "account:groceries",
        kind: "account",
        label: "Food / Groceries",
        treeLabel: "Groceries",
        parentValue: "group:food",
      },
    ],
  },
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
const loadHistory: LoadReportHistory = async ({ data }) =>
  data.expenseScope
    ? {
        ...historyBatch,
        scopeSelection: {
          ...historyBatch.scopeSelection,
          expenses: data.expenseScope,
        },
        points: historyBatch.points.map((point, index) => ({
          ...point,
          expenses: [450, 0, 150][index],
        })),
      }
    : historyBatch;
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
  tags: ["regression", "!autodocs"],
  args: { loadHistory: fn(loadHistory) },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = within(
      await canvas.findByRole("region", { name: "Monthly History" }),
    );
    const selector = history.getByRole("textbox", { name: "Metric" });
    await waitFor(() => expect(history.getByText("Total")).toBeVisible());
    await userEvent.click(selector);
    await userEvent.clear(selector);
    await userEvent.type(selector, "Groceries");
    await userEvent.click(
      await history.findByRole("option", { name: "Groceries" }),
    );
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

const december = {
  ...deriveOverviewFromSelectedPeriodValue("2025"),
  periodDateRange: { from: "2025-12-01", to: "2025-12-31" },
  minBookingDate: "2025-12-01",
  historyScopeTotals: {
    ...overview.historyScopeTotals,
    expenses: { "account:groceries": 450, "group:food": 450 },
  },
};
function YearNavigation(props: ReportPageViewProps) {
  const [year, setYear] = useState("2026");
  return (
    <ReportPageView
      {...props}
      overview={year === "2026" ? overview : december}
      selectedPeriodValue={year}
      onPeriodChange={setYear}
    />
  );
}

function changeYear(available: boolean): Story {
  const load: LoadReportHistory = async (request) => {
    const batch = await loadHistory(request);
    if (request.data.before !== "2026-01") return batch;
    return {
      ...batch,
      scopeOptions: available
        ? batch.scopeOptions
        : { ...batch.scopeOptions, expenses: [] },
      points: [
        {
          ...batch.points[0],
          periodValue: "2025-12",
          periodLabel: "December 2025",
          periodEndDate: "2025-12-31",
        },
      ],
    };
  };
  return {
    tags: ["regression", "!autodocs"],
    args: { loadHistory: fn(load) },
    render: (args) => <YearNavigation {...args} />,
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement);
      const history = within(
        await canvas.findByRole("region", { name: "Monthly History" }),
      );
      const selector = history.getByLabelText("Metric");
      await history.findByText("Total");
      await userEvent.click(selector);
      await userEvent.clear(selector);
      await userEvent.type(selector, "Groceries");
      await userEvent.click(
        await history.findByRole("option", { name: "Groceries" }),
      );
      await history.findByRole("group", {
        name: "Expenses / Food / Groceries",
      });
      await userEvent.click(
        canvas.getByRole("button", { name: "Previous Period" }),
      );
      await expect(
        await history.findByText("Monthly Average (1 complete month)"),
      ).toBeVisible();
      await expect(selector).toHaveValue(available ? "Groceries" : "Expenses");
      await expect(args.loadHistory).toHaveBeenCalledTimes(available ? 4 : 3);
      if (!available)
        await expect(
          history.getByText(/That selection is unavailable/),
        ).toBeVisible();
    },
  };
}
export const PreserveCategory = changeYear(true);
export const MissingCategory = changeYear(false);

export const GermanMobile: Story = {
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
    const input = history.getByLabelText("Kennzahl");
    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, "Groceries");
    await userEvent.click(
      await history.findByRole("option", { name: "Groceries" }),
    );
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
