import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { chooseComparison, reportPageStoryMeta } from "./-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "./-page-view.story-fixtures";
import { historyBatch } from "./-history/card.story-fixtures";
import type { LoadReportHistory } from "./-history/use-report-history";
import { loadComparisons } from "./-breakdown.story-fixtures";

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

const loadMonthlyHistory: LoadReportHistory = async ({ data }) => ({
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
});

export const Monthly: Story = {
  name: "Monthly Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2026-02"),
      minBookingDate: "2025-12-01",
    },
    loadHistory: fn<LoadReportHistory>(loadMonthlyHistory),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("heading", { name: "History" })).toBeNull();
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).not.toHaveAttribute("aria-pressed");
    const compare = canvas.getByRole("combobox", { name: "Compare With" });
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await expect(compare).toHaveValue("Off");
    await expect(expenses).not.toHaveTextContent("%");
    await expect(args.loadHistory).not.toHaveBeenCalled();
    await chooseComparison(canvasElement, "Previous Period");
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
    await chooseComparison(canvasElement, "Historical Average");
    const header = within(
      canvasElement.querySelector<HTMLElement>(".cf-page-shell")!
        .firstElementChild as HTMLElement,
    );
    await header.findByText(/Average \(2 Months\).*Dec 2025.*Jan 2026/);
    const help = header.getByRole("button", {
      name: "Show Comparison Details",
    });
    help.focus();
    await userEvent.keyboard("{Enter}");
    const body = within(canvasElement.ownerDocument.body);
    const details = within(
      await body.findByRole("dialog", { name: "Show Comparison Details" }),
    );
    await waitFor(() =>
      expect(
        details.getByText(
          /Each period counts equally, even when a metric’s value is zero/,
        ),
      ).toBeVisible(),
    );
    await expect(
      details.getByText(
        /up to 12 earlier periods that start on or after the first day of the account book/,
      ),
    ).toBeVisible();
    await expect(details.getByText(/Dec 1.*31, 2025/)).toBeVisible();
    await expect(details.getByText(/Jan 1.*31, 2026/)).toBeVisible();
    await expect(details.getByText(/balances on Jan 31, 2026/)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(help).toHaveFocus());
    await expect(expenses).toHaveTextContent("175%");
    await expect(
      canvas.getByTestId("period-stat-card-savings"),
    ).toHaveTextContent("Savings Rate");
    await chooseComparison(canvasElement, "Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await header.findByText(/Compared with Jan 1.*31, 2026/);
    await expect(header.queryByText(/Average \(2 Months\)/)).toBeNull();
    await chooseComparison(canvasElement, "Off");
    await expect(
      header.queryByRole("button", { name: "Show Comparison Details" }),
    ).toBeNull();
    await expect(expenses).not.toHaveTextContent("%");
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};
export const SpecificPeriod: Story = {
  name: "Specific Period Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: fn<LoadReportHistory>(async ({ data }) => ({
      ...historyBatch,
      points: [
        {
          ...historyBatch.points[0],
          periodValue: data.baselinePeriod ?? "2026-01",
          periodEndDate: data.baselinePeriod ? "2023-12-31" : "2026-01-31",
          expenses: data.baselinePeriod ? 2500 : 1500,
        },
      ],
    })),
    loadBreakdownComparisons: async (request) => {
      const batch = await loadComparisons({
        ...request,
        data: { ...request.data, mode: "previous" },
      });
      if (request.data.mode !== "2023-12") return batch;
      const period = {
        periodValue: "2023-12",
        from: "2023-12-01",
        to: "2023-12-31",
      };
      return {
        ...batch,
        mode: request.data.mode,
        periods: [period],
        averages: { ...batch.averages!, ranges: [period] },
      };
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const compare = canvas.getByRole("combobox", { name: "Compare With" });
    await userEvent.click(compare);
    await userEvent.keyboard("December 2023");
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole("option", { name: "December 2023" }),
    );
    await waitFor(() => expect(compare).toHaveValue("December 2023"));
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          comparisonPeriod: "2026-02",
          baselinePeriod: "2023-12",
          pageSize: 1,
        }),
      }),
    );
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await waitFor(() => expect(expenses).toHaveTextContent("120%"));
    await expect(
      await canvas.findByTestId("period-breakdown-key"),
    ).toHaveTextContent(/Dec 1.*31, 2023/);
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await table.findByText("December 2023");
    const travel = (await table.findByText("Travel")).closest<HTMLElement>(
      '[role="row"]',
    )!;
    await userEvent.dblClick(within(travel).getByText("3,000.00"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "travel",
      "2023-12",
    );
    await chooseComparison(canvasElement, "Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await table.findByText("Previous Period");
  },
};

export const GermanMobile: Story = {
  name: "German Comparison Details on Mobile",
  tags: ["regression", "!autodocs"],
  globals: {
    language: "de",
    locale: "de-DE",
    viewport: { value: "cashfolioMobile", isRotated: false },
  },
  args: {
    overview: Monthly.args?.overview,
    loadHistory: loadMonthlyHistory,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      canvas.getByRole("combobox", { name: "Vergleichen mit" }),
    );
    await userEvent.click(
      await body.findByRole("option", { name: "Historischer Durchschnitt" }),
    );
    const help = await canvas.findByRole("button", {
      name: "Vergleichsdetails anzeigen",
    });
    await expect(
      canvas.getByText(/Durchschnitt \(2 Monate\).*2025.*2026/),
    ).toBeVisible();
    await userEvent.click(help);
    const dialog = await body.findByRole("dialog", {
      name: "Vergleichsdetails anzeigen",
    });
    await waitFor(() => {
      expect(dialog).toBeVisible();
      expect(dialog.getBoundingClientRect().left).toBeGreaterThanOrEqual(0);
      expect(dialog.getBoundingClientRect().right).toBeLessThanOrEqual(
        window.innerWidth,
      );
    });
    await expect(dialog).toHaveTextContent(/Stand vom 31\.01\.2026/);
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
    await chooseComparison(canvasElement, "Previous Period");
    const warning = await canvas.findByTestId(
      "period-skipped-valuations-warning",
    );
    await expect(warning).toHaveTextContent(
      "Some comparison values are incomplete",
    );
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveTextContent("+CHF 50.00 (+100%)");
    await chooseComparison(canvasElement, "Off");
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
    await chooseComparison(canvasElement, "Previous Period");
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await chooseComparison(canvasElement, "Historical Average");
    await canvas.findByRole("button", { name: "Retry" });
    await expect(
      canvas.queryByRole("button", { name: "Show Comparison Details" }),
    ).toBeNull();
    await expect(expenses).not.toHaveTextContent("%");
    await expect(within(expenses).getByTestId("stat-value")).toBeVisible();
    await chooseComparison(canvasElement, "Previous Period");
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
    await chooseComparison(canvasElement, "Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await chooseComparison(canvasElement, "Historical Average");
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
    await chooseComparison(canvasElement, "Previous Period");
    await canvas.findByRole("button", { name: "Reload Report" });
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).not.toHaveTextContent("%");
    await expect(
      canvas.getByText("Comparison data no longer matches this report."),
    ).toHaveAttribute("role", "alert");
  },
};
