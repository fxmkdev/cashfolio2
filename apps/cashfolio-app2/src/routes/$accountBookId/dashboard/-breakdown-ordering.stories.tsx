import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ReportPageView } from "./-page-view";
import {
  baseOverview,
  clearReportStorySessionStorage,
} from "./-page-view.story-fixtures";

const bookId = "report-bar-ordering";
const hierarchy = [
  {
    id: "account:smaller",
    label: "Smaller Category",
    kind: "account" as const,
    amount: 100,
    children: [],
  },
  {
    id: "account:largest",
    label: "Largest Category",
    kind: "account" as const,
    amount: 400,
    children: [],
  },
];
const overview = {
  ...baseOverview,
  expenseBreakdown: {
    ...baseOverview.expenseBreakdown,
    hierarchy,
    totalAmount: 500,
  },
  incomeBreakdown: {
    ...baseOverview.incomeBreakdown,
    hierarchy,
    totalAmount: 500,
  },
};

const meta = {
  title: "Screens/Dashboard/Breakdowns/Ordering",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: ReportPageView,
  args: {
    accountBookId: bookId,
    overview,
    selectedPeriodValue: overview.selectedPeriodValue,
    onPeriodChange: fn(),
    onBreakdownAccountDoubleClick: fn(),
  },
  loaders: [
    () => {
      clearReportStorySessionStorage(bookId);
      return {};
    },
  ],
} satisfies Meta<typeof ReportPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

async function expectTopToBottom(
  canvasElement: HTMLElement,
  mode: "Expenses" | "Income",
) {
  const canvas = within(canvasElement);
  const typeControl = within(await canvas.findByLabelText("Breakdown Type"));
  await userEvent.click(typeControl.getByRole("radio", { name: mode }));
  const chart = await canvas.findByTestId("period-breakdown-chart");
  chart.scrollIntoView({ block: "center" });
  for (const [verticalFraction, label, amount] of [
    [0.25, "Largest Category", "400"],
    [0.75, "Smaller Category", "100"],
  ] as const) {
    await waitFor(async () => {
      const target = chart.querySelector<HTMLElement>(".ag-charts-series-area");
      expect(target).toBeTruthy();
      const box = target!.getBoundingClientRect();
      await userEvent.pointer({
        target: target!,
        coords: {
          clientX: box.left + box.width * 0.1,
          clientY: box.top + box.height * verticalFraction,
        },
      });
      const tooltip = chart.querySelector(".ag-charts-tooltip");
      expect(tooltip).toBeVisible();
      expect(tooltip).toHaveTextContent(label);
      expect(tooltip).toHaveTextContent(amount);
    });
  }
}

export const Default: Story = {
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const ExpensesLargestFirst: Story = {
  ...Default,
  name: "Expenses Largest First Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) =>
    expectTopToBottom(canvasElement, "Expenses"),
};
export const IncomeLargestFirst: Story = {
  ...Default,
  name: "Income Largest First Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => expectTopToBottom(canvasElement, "Income"),
};
