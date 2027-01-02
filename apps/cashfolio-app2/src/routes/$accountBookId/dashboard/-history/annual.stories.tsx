import { monthlyActuals } from "./card.story-fixtures";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within, waitFor } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { selectGroceries } from "./card.story-helpers";
import { annualFixture } from "./annual-history.test-support";
import type { LoadReportHistory } from "./use-report-history";

const { overview, batch } = annualFixture(2);
const load = fn<LoadReportHistory>(async ({ data }) =>
  data.expenseScope
    ? {
        ...batch,
        scopeSelection: {
          ...batch.scopeSelection,
          expenses: data.expenseScope,
        },
        points: batch.points.map((point, index) => ({
          ...point,
          expenses: index ? 600 : 0,
        })),
      }
    : batch,
);

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Annual Actuals",
  args: {
    ...reportPageStoryMeta.args,
    overview,
    selectedPeriodValue: overview.selectedPeriodValue,
    loadHistory: load,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const ShortBook: Story = {
  name: "Annual Actuals Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await canvas.findByRole("region", { name: "Yearly History" });
    const history = within(card);
    await history.findByText("2024–2025");
    await expect(history.getByText("Monthly")).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Show History · Expenses" }),
    );
    await expect(
      await history.findByRole("group", { name: "Expenses (2024–2025)" }),
    ).toBeVisible();
    await expect(canvas.queryByText("Compare With")).toBeNull();
    await selectGroceries(history);
    await expect(
      await history.findByRole("group", {
        name: "Expenses / Food / Groceries (2024–2025)",
      }),
    ).toBeVisible();
    await expect(
      history.getByRole("button", { name: /600\.00/ }),
    ).toBeVisible();
    await waitFor(() =>
      expect(card.querySelector("canvas")).toBeInTheDocument(),
    );
    await userEvent.click(history.getByRole("button", { name: "Lines" }));
    const menu = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await menu.findByRole("menuitemcheckbox", { name: "Rolling Average" }),
    );
    await userEvent.keyboard("{Escape}");
    await expect(
      await history.findByText(/Rolling Average \(2 years\).*300/),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByTestId("period-stat-card-netWorth"));
    await expect(await history.findByText(/Closing Balance/)).toBeVisible();
    await expect(history.queryByText(/Annual Average/)).toBeNull();
    await expect(load.mock.calls.map(([{ data }]) => data)).toEqual([
      expect.objectContaining({
        annualReport: true,
        granularity: "year",
        pageSize: 2,
        before: "2026",
      }),
      expect.objectContaining({
        annualReport: true,
        granularity: "year",
        pageSize: 2,
        before: "2026",
        expenseScope: "account:groceries",
      }),
    ]);
  },
};
const stale = fn<LoadReportHistory>(async () => ({
  ...batch,
  revision: "changed",
}));
export const RetryAndReload: Story = {
  name: "Annual Retry and Reload Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: stale },
  beforeEach: () => {
    stale.mockRejectedValueOnce(new Error("Offline"));
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = within(
      await canvas.findByRole("region", { name: "Yearly History" }),
    );
    await userEvent.click(
      await history.findByRole("button", { name: "Retry" }),
    );
    await expect(
      await history.findByRole("button", { name: "Reload Dashboard" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("button", { name: /Show History/ }),
    ).toBeNull();
    await expect(
      canvas.getByTestId("period-analysis-section"),
    ).toBeInTheDocument();
  },
};

const multiPage = annualFixture(5);
const delayed = fn<LoadReportHistory>(async ({ data, signal }) => {
  if (data.granularity === "year") return multiPage.batch;
  if (delayed.mock.calls.length === 2) {
    await new Promise<void>((resolve) =>
      signal.addEventListener("abort", () => resolve(), { once: true }),
    );
  }
  return monthlyActuals(data);
});
export const CancelInitialMonths: Story = {
  tags: ["regression", "!autodocs"],
  args: {
    overview: multiPage.overview,
    selectedPeriodValue: multiPage.overview.selectedPeriodValue,
    loadHistory: delayed,
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByRole("region", {
        name: "Yearly History",
      }),
    );
    await card.findByText("2021–2025");
    await card.findByRole("combobox", { name: "Explore Period" });
    const region = within(canvasElement).getByRole("region", {
      name: "Yearly History",
    });
    region.style.maxWidth = "375px";
    const height = region.offsetHeight;
    await userEvent.click(card.getByText("Monthly"));
    const cancel = await card.findByRole("button", { name: "Cancel" });
    await expect(card.getByText("Loading monthly history…")).toBeVisible();
    await expect(region.offsetHeight).toBe(height);
    await userEvent.click(cancel);
    const resume = await card.findByRole("button", { name: "Resume Loading" });
    await waitFor(() =>
      expect(delayed.mock.calls[1][0].signal.aborted).toBe(true),
    );
    await expect(delayed).toHaveBeenCalledTimes(2);
    await expect(region.offsetHeight).toBe(height);
    await userEvent.click(resume);
    const picker = await card.findByRole("combobox", {
      name: "Explore Period",
    });
    await expect(within(picker).getAllByRole("option")).toHaveLength(61);
    await expect(delayed).toHaveBeenCalledTimes(5);
    region.style.maxWidth = "";
  },
};
