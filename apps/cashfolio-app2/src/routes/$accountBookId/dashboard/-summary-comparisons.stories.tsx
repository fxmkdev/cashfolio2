import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { chooseComparison, reportPageStoryMeta } from "./-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "./-page-view.story-fixtures";
import { historyBatch, monthlyActuals } from "./-history/card.story-fixtures";
import {
  expectActiveRange,
  monthlyHistory,
} from "./-history/card.story-helpers";
import type { LoadReportHistory } from "./-history/use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Comparisons",
  args: {
    ...reportPageStoryMeta.args,
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2026-02"),
      // Match the partial March point returned by monthlyActuals.
      maxDate: "2026-03-18",
    },
    selectedPeriodValue: "2026-02",
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

const loadMonthlyHistory: LoadReportHistory = async ({ data }) =>
  !data.comparisonPeriod
    ? monthlyActuals(data)
    : {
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
      };

export const Monthly: Story = {
  name: "Monthly Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...meta.args.overview,
      minBookingDate: "2025-12-01",
    },
    loadHistory: fn<LoadReportHistory>(loadMonthlyHistory),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    await expect(history.queryByText("Change")).toBeNull();
    await expect(history.getByRole("radio", { name: "Monthly" })).toBeChecked();
    await expect(
      history.getByRole("radio", { name: "Yearly" }),
    ).not.toBeChecked();
    const compare = canvas.getByRole("button", { name: "Compare With" });
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await expect(compare).toHaveTextContent("No Comparison");
    await expect(expenses).not.toHaveTextContent("%");
    await userEvent.click(expenses);
    await expect(history.getByLabelText("Metric")).toHaveValue("Expenses");
    await expectActiveRange(history, "All");
    // The report and both metrics' March context load before comparisons.
    await expect(args.loadHistory).toHaveBeenCalledTimes(3);
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ before: "2026-03", pageSize: 3 }),
      }),
    );
    await chooseComparison(canvasElement, "Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.hover(expenses);
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      /5,500\.00/,
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("tooltip")).toBeNull());
    await userEvent.unhover(expenses);
    expenses.focus();
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      /5,500\.00.*4,000\.00/,
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("tooltip")).toBeNull());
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
    await history.findByText("Change");
    await history.findByText(/Average \(2 Months\).*Dec 2025.*Jan 2026/);
    await header.findByText(/Average \(2 Months\).*Dec 2025.*Jan 2026/);
    const help = header.getByRole("button", {
      name: "Show Comparison Details",
    });
    help.focus();
    await userEvent.keyboard("{Enter}");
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
    await chooseComparison(canvasElement, "No Comparison");
    await expect(
      header.queryByRole("button", { name: "Show Comparison Details" }),
    ).toBeNull();
    await expect(expenses).not.toHaveTextContent("%");
    await expect(history.getByLabelText("Metric")).toHaveValue("Expenses");
    await expect(history.queryByText("Change")).toBeNull();
    await expect(args.loadHistory).toHaveBeenCalledTimes(5);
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
    const view = canvas.getByRole("button", { name: "Ansicht" });
    await userEvent.click(view);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Vergleichen mit" }),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Historischer Durchschnitt" }),
    );
    await waitFor(() => expect(view).toHaveFocus());
    const help = await canvas.findByRole("button", {
      name: "Vergleichsdetails anzeigen",
    });
    await expect(
      within(help.closest("header")!).getByRole("status"),
    ).toHaveTextContent("Historischer Durchschnitt");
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
    await expect(dialog).toHaveTextContent(
      /Durchschnitt \(2 Monate\).*2025.*2026/,
    );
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
    loadHistory: async ({ data }) =>
      !data.comparisonPeriod
        ? monthlyActuals(data)
        : {
            ...historyBatch,
            points: [
              {
                ...historyBatch.points[0],
                expenses: 50,
                incomplete: { flows: true, balances: false },
              },
            ],
          },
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
    ).toHaveTextContent("+CHF 50 (+100%)");
    await chooseComparison(canvasElement, "No Comparison");
    await expect(warning).not.toBeInTheDocument();
  },
};

export const MonthlyAverageFailure: Story = {
  name: "Monthly Comparison Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async ({ data }) => {
      if (!data.comparisonPeriod) return monthlyActuals(data);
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
      (await monthlyHistory(canvas)).getByText("Total"),
    ).toBeVisible();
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
    loadHistory: fn<LoadReportHistory>(loadMonthlyHistory),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const expenses = canvas.getByTestId("period-stat-card-expenses");
    await chooseComparison(canvasElement, "Previous Period");
    await waitFor(() => expect(expenses).toHaveTextContent("266.7%"));
    await chooseComparison(canvasElement, "Historical Average");
    await (
      await monthlyHistory(canvas)
    ).findByText("An average needs at least two comparable periods.");
    await expect(expenses).toHaveTextContent("—");
    await expect(
      canvas.getByTestId("period-stat-card-netWorth"),
    ).toHaveTextContent("1.1%");
    await expectActiveRange(await monthlyHistory(canvas), "All");
    // One report, one March context page and one previous-month comparison.
    await expect(args.loadHistory).toHaveBeenCalledTimes(3);
  },
};

export const MismatchedComparison: Story = {
  name: "Reject Scoped Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: async ({ data }) =>
      !data.comparisonPeriod
        ? monthlyActuals(data)
        : {
            ...historyBatch,
            points: [historyBatch.points[0]],
            scopeSelection: {
              ...historyBatch.scopeSelection,
              expenses: "account:groceries",
            },
          },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    await canvas.findByRole("button", { name: "Reload Dashboard" });
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).not.toHaveTextContent("%");
    await expect(
      canvas.getByText("Comparison data no longer matches the dashboard."),
    ).toHaveAttribute("role", "alert");
  },
};
