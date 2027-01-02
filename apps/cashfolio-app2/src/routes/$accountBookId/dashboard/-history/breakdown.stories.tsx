import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Box } from "@mantine/core";
import {
  reportPageStoryMeta,
  chooseComparison,
} from "../-page-view.story-meta";
import { loadWithPriorMonths, olderBook } from "./card.story-fixtures";
import { monthlyHistory } from "./card.story-helpers";
import type { LoadReportHistory } from "./use-report-history";
import type { LoadBreakdownComparisons } from "../-breakdown/-use-breakdown-comparisons";
import { snapshot } from "../-breakdown.story-fixtures";

const groceries = {
  id: "account:groceries",
  label: "Groceries",
  kind: "account" as const,
  amount: 600,
  children: [],
};
const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/History/Breakdowns",
  args: {
    ...reportPageStoryMeta.args,
    overview: {
      ...olderBook,
      expenseBreakdown: {
        ...olderBook.expenseBreakdown,
        hierarchy: [
          {
            id: "group:food",
            label: "Food",
            kind: "group" as const,
            amount: 600,
            children: [groceries],
          },
          olderBook.expenseBreakdown.hierarchy[0],
        ],
      },
    },
    selectedPeriodValue: "2026",
    loadHistory: fn(loadWithPriorMonths),
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

async function checkPosition(root: HTMLElement) {
  const heading = within(root).getByRole("heading", { name: "History" });
  const card = heading.closest("[data-report-section]")!;
  const toolbar = root.querySelector("[data-report-toolbar]")!;
  await waitFor(() => {
    expect(heading).toHaveFocus();
    expect(
      card.getBoundingClientRect().top - toolbar.getBoundingClientRect().bottom,
    ).toBeCloseTo(8, 0);
  });
}

async function selectFood(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByRole("button", { name: "Show History · Expenses" });
  const chart = canvas.getByTestId("period-breakdown-chart");
  chart.scrollIntoView({ block: "center" });
  let target: HTMLElement;
  let coords: { clientX: number; clientY: number };
  await waitFor(async () => {
    target = chart.querySelector<HTMLElement>(".ag-charts-series-area")!;
    const box = target.getBoundingClientRect();
    coords = {
      clientX: box.left + box.width * 0.1,
      clientY: box.top + box.height * 0.75,
    };
    await userEvent.pointer({ target, coords });
    expect(chart.querySelector(".ag-charts-tooltip")).toHaveTextContent("Food");
  });
  const top = chart.getBoundingClientRect().top;
  await userEvent.pointer({
    target: target!,
    coords: coords!,
    keys: "[MouseLeft]",
  });
  const show = await canvas.findByRole("button", {
    name: "Show History · Food",
  });
  await expect(chart.getBoundingClientRect().top).toBe(top);
  return { chart, target: target!, coords: coords!, show };
}

export const Chart: Story = {
  name: "Chart Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    const { chart, target, coords, show } = await selectFood(canvasElement);
    await expect(history.getByLabelText("Metric")).toHaveValue("Total Return");
    await userEvent.click(show);
    await history.findByRole("group", { name: "Expenses / Food" });
    await checkPosition(canvasElement);
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await expect(args.onBreakdownAccountDoubleClick).not.toHaveBeenCalled();
    chart.scrollIntoView({ block: "center" });
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear History Selection" }),
    );
    await canvas.findByRole("button", { name: "Show History · Expenses" });
    await userEvent.pointer({
      target,
      coords,
      keys: "[MouseLeft][MouseLeft]",
    });
    await canvas.findByText("Food", { exact: true });
    await expect(
      canvas.getByRole("button", { name: "Show History · Food" }),
    ).toBeVisible();
  },
};

let comparison: Promise<void>;
let releaseComparison: () => void;

export const LateComparison: Story = {
  name: "Selection Survives Late Comparison Interaction Test",
  tags: ["regression", "!autodocs"],
  beforeEach: () => {
    comparison = new Promise<void>((resolve) => {
      releaseComparison = resolve;
    });
  },
  args: {
    loadBreakdownComparisons: fn<LoadBreakdownComparisons>(async ({ data }) => {
      await comparison;
      const periods = [
        { periodValue: "2025", from: "2025-01-01", to: "2025-03-27" },
      ];
      return {
        ...snapshot,
        periodDateRange: olderBook.periodDateRange,
        mode: data.mode,
        periods,
        averages: {
          count: 1,
          ranges: periods,
          income: { total: 0, skipped: 0, rows: [] },
          expense: {
            total: 400,
            skipped: 0,
            rows: [
              {
                id: "group:food",
                name: "Food",
                parentId: undefined,
                kind: "group",
                average: 400,
              },
            ],
          },
        },
      };
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    const history = await monthlyHistory(canvas);
    await selectFood(canvasElement);
    await expect(canvas.queryByTestId("period-breakdown-key")).toBeNull();
    releaseComparison();
    await canvas.findByTestId("period-breakdown-key");
    await userEvent.click(
      canvas.getByRole("button", { name: "Show History · Food" }),
    );
    await history.findByRole("group", { name: "Expenses / Food" });
  },
};

export const Table: Story = {
  name: "Table Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await chooseComparison(canvasElement, "Previous Period");
    const history = await monthlyHistory(canvas);
    await userEvent.click(history.getByText("Yearly"));
    const yearly = within(
      await canvas.findByRole("region", { name: "Yearly History" }),
    );
    await yearly.findByText("Previous Period");
    const mode = within(
      canvas.getByLabelText("Breakdown Chart Type"),
    ).getByRole("radio", { name: "Table" });
    await userEvent.click(mode);
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    const action = await table.findByRole("button", {
      name: "Show History · Food",
    });
    await expect(
      table.queryByRole("button", { name: /Show History.*Housing/ }),
    ).toBeNull();
    const leaf = await table.findByRole("button", {
      name: "Show History · Food / Groceries",
    });
    const cell = leaf.closest<HTMLElement>('[role="gridcell"]')!;
    cell.scrollIntoView({ block: "center" });
    cell.focus();
    await userEvent.keyboard("{Enter}");
    await yearly.findByRole("group", { name: "Expenses / Food / Groceries" });
    await checkPosition(canvasElement);
    await expect(mode).toBeChecked();
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await expect(args.onBreakdownAccountDoubleClick).not.toHaveBeenCalled();
    await expect(args.loadHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          granularity: "year",
          comparisonPeriod: "2026",
          expenseScope: "account:groceries",
        }),
      }),
    );
    cell.scrollIntoView({ block: "center" });
    cell.focus();
    await userEvent.keyboard(" ");
    await checkPosition(canvasElement);
    const picker = yearly.getByRole("combobox", { name: "Explore Period" });
    await userEvent.click(yearly.getByRole("button", { name: "3Y" }));
    await within(picker).findByRole("option", { name: "2025" });
    await userEvent.selectOptions(picker, "2025");
    await expect(
      yearly.getByRole("button", { name: "Category Ledger" }),
    ).toBeVisible();
    await userEvent.click(action);
    await yearly.findByRole("group", { name: "Expenses / Food" });
    await expect(
      await yearly.findByRole("combobox", { name: "Explore Period" }),
    ).toHaveValue("");
    await expect(
      yearly.queryByRole("button", { name: "Category Ledger" }),
    ).toBeNull();
    await checkPosition(canvasElement);
    await userEvent.dblClick(table.getByText("Groceries"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "groceries",
    );
  },
};

export const Narrow: Story = {
  name: "Narrow Touch Interaction Test",
  tags: ["regression", "!autodocs"],
  decorators: [
    (Story) => (
      <Box w={360}>
        <Story />
      </Box>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const target = await canvas.findByRole("button", {
      name: "Show History · Expenses",
    });
    target.scrollIntoView({ block: "center" });
    await userEvent.pointer([
      { target, keys: "[TouchA>]" },
      { keys: "[/TouchA]" },
    ]);
    await (
      await monthlyHistory(canvas)
    ).findByRole("group", { name: "Expenses" });
    await checkPosition(canvasElement);
  },
};

export const Delayed: Story = {
  name: "Delayed Scope Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: fn<LoadReportHistory>(async (request) => {
      if (request.data.expenseScope && !request.data.before) {
        await new Promise<void>((resolve) =>
          request.signal.addEventListener("abort", () => resolve(), {
            once: true,
          }),
        );
      }
      return loadWithPriorMonths(request);
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await userEvent.click(
      within(canvas.getByLabelText("Breakdown Chart Type")).getByRole("radio", {
        name: "Table",
      }),
    );
    const table = within(await canvas.findByTestId("period-breakdown-table"));
    await userEvent.click(
      await table.findByRole("button", { name: "Show History · Food" }),
    );
    await history.findByRole("status");
    await checkPosition(canvasElement);
    const total = table.getByRole("button", {
      name: "Show History · Expenses",
    });
    total.scrollIntoView();
    await userEvent.click(total);
    await history.findByRole("group", { name: "Expenses" });
    const scoped = args.loadHistory?.mock.calls.find(
      ([request]) => request.data.expenseScope && !request.data.before,
    );
    await expect(scoped?.[0].signal.aborted).toBe(true);
    await checkPosition(canvasElement);
  },
};

export const GainLoss: Story = {
  name: "Gain/Loss Account Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    loadHistory: fn<LoadReportHistory>(async (request) => {
      const batch = await loadWithPriorMonths(request);
      return {
        ...batch,
        scopeOptions: {
          ...batch.scopeOptions,
          gainsLosses: [
            {
              kind: "account",
              grouping: "accountStructure",
              value: "account:account-cash-usd-1",
              label: "Cash Account USD 1",
            },
          ],
        },
        scopeSelection: {
          ...batch.scopeSelection,
          gainsLosses: request.data.gainLossScope ?? "total",
        },
      };
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await userEvent.click(
      within(canvas.getByLabelText("Gains/Losses Chart Type")).getByRole(
        "radio",
        { name: "Table" },
      ),
    );
    const table = within(
      await canvas.findByTestId("period-gains-losses-breakdown-table"),
    );
    await userEvent.click(
      await table.findByRole("button", {
        name: "Show History · Cash Account USD 1",
      }),
    );
    await history.findByRole("group", {
      name: "Gain/Loss / By Account Structure / Cash Account USD 1",
    });
    await expect(args.onGainLossUnitAccountDoubleClick).not.toHaveBeenCalled();
    await userEvent.dblClick(table.getByText("Cash Account USD 1"));
    await expect(args.onGainLossUnitAccountDoubleClick).toHaveBeenCalledWith(
      "account-cash-usd-1",
    );
  },
};

export const Missing: Story = {
  name: "No History Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { loadHistory: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("period-breakdown-chart");
    await expect(
      canvas.queryByRole("button", { name: /Show History/ }),
    ).toBeNull();
  },
};
