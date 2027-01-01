import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { deriveOverviewFromSelectedPeriodValue } from "../-page-view.story-fixtures";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { loadHistory, monthlyActuals } from "./card.story-fixtures";
import { monthlyHistory, selectGroceries } from "./card.story-helpers";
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
    await expect(figures).toHaveTextContent(
      "Trailing Monthly Average (2 complete months)",
    );
    await expect(
      within(figures).getByRole("button", { name: /225\.00$/ }),
    ).toHaveTextContent(/225$/);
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
      periodDateRange: { from: "2026-03-01", to: "2026-03-17" },
    },
    loadHistory: fn<LoadReportHistory>(async ({ data }) =>
      monthlyActuals(data),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const history = await monthlyHistory(within(canvasElement));
    await history.findByText(/Mar 12.*17, 2026/, { selector: "p" });
    await expect(
      history.getByText("Trailing Monthly Average (0 complete months)"),
    ).toBeVisible();
    await expect(history.getByText("—")).toBeVisible();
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

export const BalanceAfterAverageFailure: Story = {
  name: "Closing Balances After a Failed Monthly Average",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "mtd",
    overview: {
      ...deriveOverviewFromSelectedPeriodValue("mtd"),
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
    await history.findByRole("button", { name: "Retry" });
    for (const metric of ["netWorth", "assets", "liabilities"]) {
      await userEvent.click(canvas.getByTestId(`period-stat-card-${metric}`));
      await expect(await history.findByText("Closing Balance")).toBeVisible();
      await expect(history.queryByRole("alert")).toBeNull();
    }
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};
