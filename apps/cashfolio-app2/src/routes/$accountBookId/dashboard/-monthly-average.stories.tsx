import { Box } from "@mantine/core";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ReportPageView } from "./-page-view";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import {
  historyBatch,
  loadWithPriorMonths,
  olderBook,
} from "./-history/card.story-fixtures";
import { monthlyHistory, selectGroceries } from "./-history/card.story-helpers";
import type { LoadReportHistory } from "./-history/use-report-history";
import { loadAverages, snapshot } from "./-breakdown.story-fixtures";
import type { LoadBreakdownAverages } from "./-breakdown/-use-breakdown-averages";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Monthly Average",
  globals: { language: "en", locale: "en-US" },
};
export default meta;
type Story = StoryObj<typeof meta>;

const year = {
  ...olderBook,
  maxDate: "2026-03-01",
  periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
};
const load = fn<LoadReportHistory>(async (request) => {
  const batch = await loadWithPriorMonths(request);
  if (request.data.comparisonPeriod)
    return {
      ...batch,
      points: batch.points.map((point) => ({
        ...point,
        periodEndDate: point.periodValue + "-02-28",
      })),
    };
  if (request.data.before === "2026-01") return batch;
  return { ...batch, points: batch.points.slice(0, 2) };
});

async function choose(element: HTMLElement, name: string) {
  const control = within(element).getByRole("combobox", { name: "Show As" });
  await userEvent.click(control);
  await userEvent.click(
    await within(element.ownerDocument.body).findByRole("option", { name }),
  );
  await expect(control).toHaveValue(name);
}

export const RestoredYear: Story = {
  name: "Restore Year Without Transient Comparisons Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: year,
    selectedPeriodValue: "2026",
    loadHistory: load,
    loadBreakdownComparisons: fn(),
    loadBreakdownAverages: fn<LoadBreakdownAverages>(async (request) => {
      const { averages } = await loadAverages(request);
      return {
        ...snapshot,
        periodDateRange: year.periodDateRange,
        averages: averages && {
          ...averages,
          count: 3,
          ranges: [2023, 2024, 2025].map((y) => ({
            from: y + "-01-01",
            to: y + "-02-28",
          })),
        },
      };
    }),
  },
  render: (args) => {
    sessionStorage.setItem(
      "cashfolio:reportPageState:" + args.accountBookId,
      JSON.stringify({
        showAs: { year: "monthlyAverage" },
        comparison: "average",
        selectedChartType: "table",
        drillPathByBreakdown: { expense: ["group:prior"] },
      }),
    );
    return <ReportPageView {...args} />;
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    await expect(canvas.getByRole("combobox", { name: "Show As" })).toHaveValue(
      "Monthly Average",
    );
    await expect(
      canvas.getByRole("button", { name: "Compare With" }),
    ).toHaveTextContent("No Comparison");
    await expect(history.queryByText(/Trailing Monthly Average/)).toBeNull();
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveAccessibleName(
      /Expenses.*2,750.00.*Monthly Average · 2 months.*5,500.00 over 2 months/,
    );
    await expect(canvas.getByTestId("flow-of-funds")).toHaveTextContent(
      /Period Totals.*Jan 1.*Feb 28, 2026/,
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await table.findByRole("columnheader", {
      name: /Monthly Average · 2 months/,
    });
    await expect(load).toHaveBeenCalledTimes(1);
    await expect(
      sessionStorage.getItem("cashfolio:reportPageState:" + args.accountBookId),
    ).toContain("group:prior");
    const selector = await selectGroceries(history);
    await history.findByText(/600/);
    await userEvent.click(history.getByText("Yearly"));
    await expect(selector).toHaveValue("Groceries");
    await expect(history.queryByText("Previous Year")).toBeNull();
    await expect(history.getByText(/600/)).toBeVisible();
    await expect(load).toHaveBeenCalledTimes(2);
    await expect(args.loadBreakdownComparisons).not.toHaveBeenCalled();
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
    await choose(canvasElement, "Total");
    await expect(
      canvas.getByRole("button", { name: "Compare With" }),
    ).toHaveTextContent("Historical Average");
    await history.findByText("Average (3 Years)");
    await table.findByText("Average (3 Years)");
    await table.findByText("Change");
    await table.findByText("Travel");
    await expect(selector).toHaveValue("Groceries");
    await waitFor(() =>
      expect(args.loadBreakdownAverages).toHaveBeenCalledTimes(1),
    );
    await userEvent.click(history.getByText("Monthly"));
    await history.findByText(/Trailing Monthly Average/);
    await choose(canvasElement, "Monthly Average");
    await expect(history.queryByText(/Trailing Monthly Average/)).toBeNull();
    await waitFor(() => expect(table.queryByText("Change")).toBeNull());
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};

export const ShortRolling: Story = {
  name: "Short 12 Months Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "12m-2026-02",
    overview: {
      ...year,
      selectedPeriodValue: "12m-2026-02",
      selectedGranularity: "rolling",
      selectedPeriodSpecifier: "rolling",
      selectedMonth: 1,
      selectedPeriodLabel: "Jan – Feb 2026",
      minBookingDate: "2026-01-01",
    },
    loadHistory: async () => ({
      ...historyBatch,
      points: historyBatch.points.slice(0, 2),
    }),
  },
  render: (args) => (
    <Box maw={390}>
      <ReportPageView {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "View" }));
    const control = await canvas.findByRole("combobox", { name: "Show As" });
    await waitFor(() => expect(control).toBeEnabled());
    await expect(control).toHaveValue("Monthly Average");
    await choose(canvasElement, "Total");
    await choose(canvasElement, "Monthly Average");
    await userEvent.keyboard("{Escape}");
    const funds = within(canvas.getByTestId("flow-of-funds"));
    const amount = funds.getAllByRole("button", {
      name: /Monthly Average · 2 months.*over 2 months/,
    })[0];
    amount.focus();
    await expect(amount).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await userEvent.pointer([{ keys: "[TouchA]", target: amount }]);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("tooltip"),
    ).toHaveTextContent("over 2 months");
  },
};

export const Partial: Story = {
  name: "Partial Month Explanation Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: olderBook, selectedPeriodValue: "2026" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const control = canvas.getByRole("combobox", { name: "Show As" });
    await expect(control).toHaveValue("Total");
    await expect(control).toBeDisabled();
    await expect(control).toHaveAccessibleDescription(
      /two complete months and no partial months/,
    );
    await expect(
      canvas.getByRole("button", { name: "Compare With" }),
    ).toBeVisible();
  },
};
