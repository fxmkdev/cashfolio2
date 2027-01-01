import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { chooseComparison, reportPageStoryMeta } from "./-page-view.story-meta";
import { deriveOverviewFromSelectedPeriodValue } from "./-page-view.story-fixtures";
import { historyBatch, monthlyActuals } from "./-history/card.story-fixtures";
import { annualFixture } from "./-history/annual-history.test-support";
import type { LoadReportHistory } from "./-history/use-report-history";
import { loadComparisons } from "./-breakdown.story-fixtures";
import type { LoadBreakdownComparisons } from "./-breakdown/-use-breakdown-comparisons";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Comparison Picker",
};
export default meta;
type Story = StoryObj<typeof meta>;
const periodDateRange = { from: "2026-03-01", to: "2026-03-17" };
function baseline(mode = "previous") {
  const periodValue =
    mode === "lastYear"
      ? "2025-03"
      : mode === "previous"
        ? "2026-02"
        : "2025-09";
  return { periodValue, from: periodValue + "-01", to: periodValue + "-17" };
}
export const Manual: Story = {
  name: "Choose and Open a Partial Comparison",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "2026-03",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2026-03"),
      periodDateRange,
      maxDate: "2026-03-18",
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) => {
      if (!data.comparisonPeriod) return monthlyActuals(data);
      const { periodValue, to } = baseline(data.comparisonMode);
      return {
        ...historyBatch,
        points: [{ ...historyBatch.points[0], periodValue, periodEndDate: to }],
      };
    }),
    loadBreakdownComparisons: fn<LoadBreakdownComparisons>(async (request) => {
      const result = await loadComparisons(request);
      const periods = [baseline(request.data.mode)];
      return {
        ...result,
        periodDateRange,
        periods,
        averages: { ...result.averages!, count: 1, ranges: periods },
      };
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Compare With" });
    const header = within(trigger.closest("header")!);
    const history = within(
      await canvas.findByRole("region", { name: "Monthly History" }),
    );
    await history.findByText(/Mar 1.*17, 2026/, { selector: "p" });
    await expect(history.queryByText("Change")).toBeNull();
    const expenses = canvas.getByRole("heading", {
      name: "Expenses Breakdown",
    });
    window.scrollBy(0, expenses.getBoundingClientRect().top - 96);
    const offset = () =>
      expenses.getBoundingClientRect().top -
      trigger.closest("header")!.getBoundingClientRect().bottom;
    const before = offset();
    await chooseComparison(canvasElement, "Same Period Last Year");
    await header.findByText(/Compared with Mar 1.*17, 2025/);
    await expect(canvas.getByTestId("period-breakdown-key")).toHaveTextContent(
      /Mar 1.*17, 2025/,
    );
    await waitFor(() => expect(offset()).toBeCloseTo(before, 0));
    await chooseComparison(canvasElement, "Select Another Period");
    const dialog = within(await canvas.findByRole("dialog"));
    const button = (name: string) => dialog.getByRole("button", { name });
    await userEvent.click(button("September 2025"));
    await expect(button("March 2026")).toBeDisabled();
    await waitFor(() =>
      expect(dialog.getByText(/Sep 1.*17, 2025/)).toBeVisible(),
    );
    await userEvent.click(button("Compare With"));
    await waitFor(() => expect(button("Select Another Period")).toHaveFocus());
    await userEvent.click(button("Select Another Period"));
    await expect(button("Apply")).toBeDisabled();
    await userEvent.click(button("September 2025"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(trigger).toHaveTextContent("Same Period Last Year");
    await history.findByText(/Mar 1.*17, 2025/);
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
    await chooseComparison(canvasElement, "Select Another Period");
    const open = within(await canvas.findByRole("dialog"));
    await userEvent.click(open.getByRole("button", { name: "September 2025" }));
    await userEvent.click(open.getByRole("button", { name: "Apply" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await history.findByText(/Sep 1.*17, 2025/);
    await header.findByText(/Compared with Sep 1.*17, 2025/);
    await expect(trigger).toHaveTextContent("Sep 2025");
    await userEvent.click(trigger);
    const choices = within(await canvas.findByTestId("comparison-choices"));
    await expect(
      choices.getByRole("button", { name: "Select Another Period" }),
    ).toHaveAccessibleDescription(/Sep 1.*17, 2025/);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          comparisonMode: "months_2025-09-01_2025-09-30",
          comparisonPeriod: "2026-03",
          pageSize: 1,
        }),
      }),
    );
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    const travel = await table.findByText("Travel");
    const cell = travel
      .closest('[role="row"]')!
      .querySelector<HTMLElement>('[col-id="baseline"]')!;
    await userEvent.dblClick(cell);
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "travel",
      "months_2025-09-01_2025-09-17",
    );
    await chooseComparison(canvasElement, "Previous Period");
    await header.findByText(/Compared with Feb 1.*17, 2026/);
    await userEvent.dblClick(
      (await table.findByText("Travel"))
        .closest('[role="row"]')!
        .querySelector<HTMLElement>('[col-id="baseline"]')!,
    );
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "travel",
      "months_2026-02-01_2026-02-17",
    );
  },
};

const { overview } = annualFixture(3, 3);
export const MobileYears: Story = {
  name: "Compare Overlapping Years on Mobile",
  tags: ["regression", "!autodocs"],
  globals: {
    language: "es",
    locale: "es-ES",
    viewport: { value: "cashfolioMobile", isRotated: false },
  },
  args: { overview, selectedPeriodValue: overview.selectedPeriodValue },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const view = canvas.getByRole("button", { name: "Ver" });
    async function open() {
      await userEvent.click(view);
      await userEvent.click(
        await canvas.findByRole("button", { name: "Comparar con" }),
      );
      await userEvent.click(
        await canvas.findByRole("button", { name: "Elegir otro período" }),
      );
      const grid = within(await canvas.findByTestId("period-year-picker"));
      const year = (name: string) => grid.getByRole("button", { name });
      await userEvent.click(year("2022"));
      for (const name of ["2022", "2023", "2024"])
        await expect(year(name)).toHaveAttribute("aria-pressed", "true");
      await expect(year("2023")).toBeDisabled();
      const dialog = await canvas.findByRole("dialog");
      await waitFor(() =>
        expect(dialog.getBoundingClientRect().right).toBeLessThanOrEqual(
          window.innerWidth,
        ),
      );
      return within(dialog);
    }
    await userEvent.click(
      (await open()).getByRole("button", { name: "Cancelar" }),
    );
    await waitFor(() => expect(view).toHaveFocus());
    await userEvent.click(
      (await open()).getByRole("button", { name: "Aplicar" }),
    );
    await waitFor(() => expect(view).toHaveFocus());
    await expect(
      within(view.closest("header")!).getByText("2022–2024", { selector: "p" }),
    ).toBeVisible();
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};

const quarter = "months_2026-01-01_2026-03-17";
export const CustomMonths: Story = {
  name: "Preview a Partially Elapsed Quarter",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: quarter,
    overview: {
      ...overview,
      selectedPeriodValue: quarter,
      selectedPeriodLabel: "Jan 1 – Mar 17, 2026",
      selectedYear: 2026,
      selectedPeriodSpecifier: "multi-year",
      periodDateRange: { from: "2026-01-01", to: "2026-03-17" },
      multiYear: {
        pin: quarter,
        rangeUnit: "months",
        yearCount: 1,
        monthCount: 0,
        partialYears: true,
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole("button", { name: "Compare With" });
    await userEvent.click(trigger);
    const dialog = within(await canvas.findByRole("dialog"));
    const button = (name: string) => dialog.getByRole("button", { name });
    await expect(button("Previous Period")).toHaveAccessibleDescription(
      /Oct 1.*Dec 17, 2025/,
    );
    await expect(button("Same Period Last Year")).toHaveAccessibleDescription(
      /Jan 1.*Mar 17, 2025/,
    );
    await userEvent.click(button("Select Another Period"));
    await userEvent.click(button("December 2025"));
    for (const name of ["December 2025", "January 2026", "February 2026"])
      await expect(button(name)).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(dialog.getByText(/Dec 1, 2025.*Feb 17, 2026/)).toBeVisible(),
    );
    await userEvent.click(button("Apply"));
    await expect(trigger).toHaveTextContent(/Dec 2025.*Feb 2026/);
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
  },
};

export const OpeningMonth: Story = {
  name: "Previous Period With Only a Closing Balance",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "2026-03",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2026-03"),
      periodDateRange: { from: "2026-03-01", to: "2026-03-15" },
      minBookingDate: "2026-02-10",
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Compare With" }));
    const choices = within(await canvas.findByTestId("comparison-choices"));
    await expect(
      choices.getByRole("button", { name: "Previous Period" }),
    ).toHaveAccessibleDescription("Closing Balance · Feb 15, 2026");
    await expect(
      choices.queryByRole("button", { name: "Select Another Period" }),
    ).toBeNull();
  },
};
