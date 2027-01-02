import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { FundNode } from "@/shared/reporting/flow-of-funds";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { historyBatch, olderBook } from "./-history/card.story-fixtures";
import { monthlyHistory, selectGroceries } from "./-history/card.story-helpers";
import type { LoadReportHistory } from "./-history/use-report-history";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Monthly Average/Pricing",
  globals: { language: "en", locale: "en-US" },
};
export default meta;
type Story = StoryObj<typeof meta>;

const year = {
  ...olderBook,
  minBookingDate: "2026-01-01",
  maxDate: "2026-03-01",
  periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
};
const units = ["Total", "Monthly Average", "Total"] as const;
async function setUnit(element: HTMLElement, name: string) {
  const control = within(element).getByRole("combobox", { name: "Show As" });
  if (!(control instanceof HTMLInputElement && control.value === name)) {
    await userEvent.click(control);
    await userEvent.click(
      await within(element.ownerDocument.body).findByRole("option", { name }),
    );
  }
  await expect(control).toHaveValue(name);
}

const structure = year.accountBreakdownsByGrouping.accountStructure;
const gains = structure.gainsLossesBreakdown;
const rows = gains.hierarchy.map((node, index) => ({
  ...node,
  totalGainLoss: index === 1 ? 600 : 0,
  realizedGainLoss: index === 1 ? 600 : 0,
  unrealizedGainLoss: 0,
}));
const all = year.flowOfFunds.all;
const sources = rows.map<FundNode>(({ id, label, totalGainLoss }, index) => {
  const issue =
    index === 0 ? "unavailable" : index === 1 ? "partial" : undefined;
  return {
    id,
    label,
    children: [],
    opening: 0,
    closing: 0,
    inflows: 0,
    outflows: totalGainLoss,
    movement: 0 - totalGainLoss,
    valuation: 0,
    change: 0 - totalGainLoss,
    ...(issue && { sourceIssues: { outflows: issue, movement: issue } }),
  };
});

export const RollingRows: Story = {
  name: "12 Months Priced and Unpriced Rows Interaction Test",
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
      stats: { ...year.stats, gainsLosses: 600 },
      flowValuation: {
        gainsLosses: {
          total: "partial",
          [rows[0].id]: "unavailable",
          [rows[1].id]: "partial",
        },
      },
      accountBreakdownsByGrouping: {
        ...year.accountBreakdownsByGrouping,
        accountStructure: {
          ...structure,
          gainsLossesBreakdown: {
            ...gains,
            totalGainLoss: 600,
            hierarchy: rows,
          },
        },
      },
      flowOfFunds: {
        ...year.flowOfFunds,
        all: {
          ...all,
          partial: true,
          sources: { accountStructure: sources, assetClass: sources },
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const funds = canvas.getByTestId("flow-of-funds");
    await userEvent.click(within(funds).getByText("Table"));
    await userEvent.click(
      within(canvas.getByLabelText("Gains/Losses Chart Type")).getByRole(
        "radio",
        { name: "Table" },
      ),
    );
    const table = await canvas.findByTestId(
      "period-gains-losses-breakdown-table",
    );
    for (const unit of units) {
      await setUnit(canvasElement, unit);
      const amount = unit === "Total" ? "600" : "300";
      await waitFor(() => {
        for (const [root, column] of [
          [funds, "outflows"],
          [funds, "movement"],
          [table, "totalGainLoss"],
        ] as const) {
          const cell = (index: number) =>
            root.querySelector<HTMLElement>(
              '[row-id="' + rows[index].id + '"] [col-id="' + column + '"]',
            );
          expect(cell(0)).toHaveTextContent("—");
          expect(cell(0)?.querySelector("button")).toHaveAccessibleName(
            /Valuation unavailable/,
          );
          expect(cell(1)).toHaveTextContent(amount + " ⚠");
          expect(cell(2)).toHaveTextContent(/CHF\s*0$/);
        }
      });
    }
  },
};

// January's priced booking makes Groceries selectable in monthly History.
// February's unpriced booking leaves the scoped subtotal partial.
const groceries = [100, 0];
const actuals = fn<LoadReportHistory>(async ({ data }) => ({
  ...historyBatch,
  scopeSelection: {
    ...historyBatch.scopeSelection,
    expenses: data.expenseScope ?? "total",
  },
  points: data.annualReport
    ? [
        {
          ...historyBatch.points[1],
          periodValue: "2026",
          periodLabel: "2026",
          periodStartDate: "2026-01-01",
          periodEndDate: "2026-02-28",
          income: 0,
          expenses: data.expenseScope ? 100 : 600,
          gainsLosses: 0,
          incomplete: { flows: true, balances: false },
          valuation: { income: "unavailable", expenses: "partial" },
        },
      ]
    : historyBatch.points.slice(0, 2).map((point, index) => ({
        ...point,
        expenses: data.expenseScope ? groceries[index] : index ? 500 : 100,
        ...(index === 1 && { incomplete: { flows: true, balances: false } }),
        income: 0,
        gainsLosses: index ? 200 : -200,
      })),
}));

export const HistoryPricing: Story = {
  name: "Year Actuals in Both History Views Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: "2026",
    overview: {
      ...year,
      stats: { ...year.stats, income: 0, expenses: 600, gainsLosses: 0 },
      historyScopeTotals: {
        ...year.historyScopeTotals,
        expenses: { "account:groceries": 100, "group:food": 100 },
      },
      flowValuation: {
        income: { total: "unavailable" },
        expenses: {
          total: "partial",
          "account:groceries": "partial",
          "group:food": "partial",
        },
      },
    },
    loadHistory: actuals,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await history.findByText("Total");
    const card = (id: string) => canvas.getByTestId("period-stat-card-" + id);
    async function check(name: string, actual: RegExp) {
      const figures = await history.findByRole("group", { name });
      const total = within(figures).getByText("Total");
      await waitFor(() =>
        expect(total.nextElementSibling).toHaveTextContent(actual),
      );
    }
    async function checkGroceries() {
      await expect(
        history.getByRole("textbox", { name: "Metric" }),
      ).toHaveValue("Groceries");
      await check("Expenses / Food / Groceries", /CHF\s*100 · Partial Data/);
    }
    for (const [index, unit] of units.entries()) {
      await setUnit(canvasElement, unit);
      if (index > 0) await checkGroceries();
      const averaging = unit === "Monthly Average";
      for (const view of ["Monthly", "Yearly"]) {
        await userEvent.click(history.getByText(view));
        if (index > 0 || view === "Yearly") await checkGroceries();
        await userEvent.click(card("income"));
        await check("Income", /— · Valuation unavailable/);
        await expect(card("income")).toHaveTextContent("—");
        await userEvent.click(card("gainsLosses"));
        await check("Gain/Loss", /CHF\s*0$/);
        await userEvent.click(card("expenses"));
        await expect(card("expenses")).toHaveTextContent(
          averaging ? "300 ⚠" : "600 ⚠",
        );
        await check("Expenses", /600 · Partial Data/);
        await selectGroceries(history);
        await checkGroceries();
        const picker = await history.findByRole("combobox", {
          name: "Explore Period",
        });
        await expect(within(picker).getAllByRole("option")).toHaveLength(
          view === "Yearly" ? 2 : 3,
        );
        if (averaging) {
          await expect(
            history.queryByText(/Trailing Monthly Average|Previous Year/),
          ).toBeNull();
        }
      }
    }
    await expect(
      actuals.mock.calls.some(
        ([{ data }]) => data.expenseScope === "account:groceries",
      ),
    ).toBe(true);
    await expect(
      actuals.mock.calls.every(
        ([{ data }]) =>
          !data.comparisonPeriod &&
          (data.annualReport
            ? data.granularity === "year" &&
              data.before === "2027" &&
              data.lifetimePeriod === "all-time_2026-01-01_2026-02-28"
            : data.before === "2026-03"),
      ),
    ).toBe(true);
  },
};

export const HistoryLinePricing: Story = {
  name: "Unpriced and Partially Priced History Lines",
  tags: ["regression", "!autodocs"],
  args: HistoryPricing.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const history = await monthlyHistory(canvas);
    await userEvent.click(canvas.getByTestId("period-stat-card-income"));
    await userEvent.click(
      await history.findByRole("button", { name: "Lines" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    for (const name of ["Rolling Average", "Cumulative"]) {
      await userEvent.click(
        await body.findByRole("menuitemcheckbox", { name }),
      );
    }
    await userEvent.keyboard("{Escape}");
    await history.findByText(
      /Rolling Average \(2 months\) — · Valuation unavailable · Cumulative — · Valuation unavailable/,
    );
    await selectGroceries(history);
    await history.findByText(
      /Rolling Average \(2 months\) CHF\s*50\.00 · Partial Data · Cumulative CHF\s*100\.00 · Partial Data/,
    );
  },
};
