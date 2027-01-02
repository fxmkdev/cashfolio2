import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { loadHistory, monthlyActuals } from "./card.story-fixtures";
import {
  expectActiveRange,
  monthlyHistory,
  selectGroceries,
} from "./card.story-helpers";
import type { LoadReportHistory } from "./use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Single Month",
};
export default meta;
type Story = StoryObj<typeof meta>;

export const MonthToDate: Story = {
  name: "Month to Date Category Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "mtd",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("mtd"),
      minBookingDate: "2026-01-01",
      periodDateRange: { from: "2026-03-01", to: "2026-03-27" },
    },
    loadHistory: fn(loadHistory),
  },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText(/Mar 1.*27, 2026/, { selector: "p" });
    await selectGroceries(history);
    const figures = await history.findByRole("group", {
      name: "Expenses / Food / Groceries",
    });
    await expect(
      within(figures).getByRole("button", { name: /150\.00$/ }),
    ).toHaveTextContent(/150$/);
    await expect(figures).not.toHaveTextContent(/Average/);
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};

export const PartialOpeningMonth: Story = {
  name: "Month to Date Starting on Book Opening",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "mtd",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("mtd"),
      minBookingDate: "2026-03-12",
      maxDate: "2026-03-18",
      periodDateRange: { from: "2026-03-01", to: "2026-03-17" },
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) =>
      monthlyActuals(data),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText(/Mar 12.*17, 2026/, { selector: "p" });
    await expect(history.queryByText(/Average/)).toBeNull();
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ pageSize: 1 }),
      }),
    );
  },
};

export const BeforeOpeningMonth: Story = {
  name: "Last Month Before Book Opening",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "last-month",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("last-month"),
      minBookingDate: "2026-03-01",
    },
    loadHistory: fn(loadHistory),
  },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText("No history is available for this month.");
    await expect(args.loadHistory).not.toHaveBeenCalled();
  },
};

export const BalancesWithoutLookback: Story = {
  name: "Closing Balances Without Extra History",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "mtd",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("mtd"),
      maxDate: "2026-03-18",
      periodDateRange: { from: "2026-03-01", to: "2026-03-17" },
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) => {
      if (data.before === "2025-04")
        throw new Error("Earlier month unavailable");
      return monthlyActuals(data);
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    for (const metric of ["netWorth", "assets", "liabilities"]) {
      await userEvent.click(canvas.getByTestId(`period-stat-card-${metric}`));
      await expect(await history.findByText("Closing Balance")).toBeVisible();
      await expect(history.queryByRole("alert")).toBeNull();
    }
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
  },
};

export const Lookback: Story = {
  name: "Month Lookback Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "mtd",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("mtd"),
      minBookingDate: "2025-08-12",
      maxDate: "2026-03-18",
      periodDateRange: { from: "2026-03-01", to: "2026-03-17" },
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) =>
      monthlyActuals(data),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await expectActiveRange(history, "6M");
    await expect(history.queryByRole("button", { name: "Report" })).toBeNull();
    await expect(
      history.getByRole("button", { name: "Zoom Out" }),
    ).toBeVisible();
    await userEvent.click(history.getByRole("button", { name: "All" }));
    await expectActiveRange(history, "All");
    await expect(
      history.getByText(/Mar 1.*17, 2026/, { selector: "p" }),
    ).toBeVisible();
    await expect(args.loadHistory).toHaveBeenCalledTimes(1);
  },
};

export const RestoreNearOpening: Story = {
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "2025-02",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("2025-02"),
      minBookingDate: "2025-01-01",
      periodDateRange: { from: "2025-02-01", to: "2025-02-28" },
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) =>
      monthlyActuals(data),
    ),
    historyNavigation: {
      open: fn(),
      restoreKey: "source",
      restore: {
        view: { metric: "totalReturn", scope: "total" },
        yearly: false,
        viewport: { from: "2025-02-01", to: "2025-02-28", preset: "Report" },
        period: "2025-02",
        offset: 340,
      },
    },
  },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await expectActiveRange(history, "6M");
    const picker = history.getByRole("combobox", { name: "Explore Period" });
    const options = within(picker).getAllByRole("option");
    await expect(options).toHaveLength(7);
    await expect(options[1]).toHaveTextContent("January 2025");
    await expect(options.at(-1)).toHaveTextContent("June 2025");
    await expect(picker).toHaveValue("2025-02");
    await userEvent.selectOptions(picker, "2025-05");
    await userEvent.click(history.getByRole("button", { name: "Dashboard" }));
    await expect(args.historyNavigation!.open).toHaveBeenCalledWith(
      expect.not.objectContaining({ viewport: expect.anything() }),
      undefined,
    );
  },
};
