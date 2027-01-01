import { groceries } from "./-multi-year.story-fixtures";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { annualFixture } from "./-history/annual-history.test-support";
import type { LoadReportHistory } from "./-history/use-report-history";
import { reportPageStoryMeta, chooseComparison } from "./-page-view.story-meta";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Previous Range",
  globals: { language: "en", locale: "en-US" },
};
export default meta;
type Story = StoryObj<typeof meta>;
async function showAs(element: HTMLElement, name: string) {
  await userEvent.click(
    within(element).getByRole("combobox", { name: "Show As" }),
  );
  await userEvent.click(
    await within(element.ownerDocument.body).findByRole("option", { name }),
  );
}
const threeYears = groceries(3);
const previous = {
  from: "2020-01-01",
  to: "2022-12-31",
  periodValue: "3y-2022",
};
export const PreviousRange: Story = {
  name: "Previous Range in Each Unit Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: threeYears,
    selectedPeriodValue: threeYears.selectedPeriodValue,
    loadHistory: fn<LoadReportHistory>(async ({ data }) => {
      const { batch } = annualFixture(3, 3);
      return {
        ...batch,
        referenceCurrency: "EUR",
        points: data.comparisonPeriod
          ? [
              {
                ...batch.points[0],
                periodValue: previous.periodValue,
                periodEndDate: previous.to,
                expenses: 18000,
                income: 38499.99,
              },
            ]
          : batch.points,
      };
    }),
    loadBreakdownComparisons: async ({ data }) => ({
      bookRevision: "example",
      referenceCurrency: "EUR",
      periodDateRange: threeYears.periodDateRange,
      mode: data.mode,
      periods: [previous],
      averages: {
        count: 1,
        ranges: [previous],
        income: { total: 0, skipped: 0, rows: [] },
        expense: {
          total: 18000,
          skipped: 0,
          rows: [
            {
              id: "account:travel",
              name: "Travel",
              kind: "account",
              parentId: undefined,
              average: 53.46,
            },
            {
              id: "group:food",
              name: "Food",
              kind: "group",
              parentId: undefined,
              average: 17946.54,
            },
          ],
        },
      },
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    const card = canvas.getByTestId("period-stat-card-expenses");
    await waitFor(() => expect(card).toHaveTextContent("+€6,000 (+100%)"));
    await showAs(canvasElement, "Monthly Average");
    await waitFor(() => expect(card).toHaveTextContent("+€500 (+100%)"));
    const body = within(canvasElement.ownerDocument.body);
    const income = canvas.getByTestId("period-stat-card-income");
    await expect(income).toHaveTextContent("+<€1");
    await expect(income).toHaveAccessibleName(/\+€0\.01 over 36 months/);
    await userEvent.hover(income);
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      "+€0.01 over 36 months",
    );
    await userEvent.unhover(income);
    await waitFor(() => expect(body.queryByRole("tooltip")).toBeNull());
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(canvas.getByTestId("period-breakdown-table"));
    const prior = (await table.findByText("Travel")).closest<HTMLElement>(
      ".ag-row",
    )!;
    await expect(prior.querySelector('[col-id="baseline"]')).toHaveTextContent(
      "1",
    );
    for (const name of [
      "1.49 · €53.46 over 36 months",
      "-1.49 · -€53.46 over 36 months",
    ]) {
      const amount = within(prior).getByRole("button", { name });
      await userEvent.click(amount);
      await expect(await body.findByRole("tooltip")).toHaveTextContent(name);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(body.queryByRole("tooltip")).toBeNull());
    }
    await showAs(canvasElement, "Total");
    await waitFor(() => expect(card).toHaveTextContent("+€18,000 (+100%)"));
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};
