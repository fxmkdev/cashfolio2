import { mixedValuations } from "./-flow-of-funds/fixtures";
import { Picker, groceries } from "./-multi-year.story-fixtures";
import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { YearSpan } from "@/shared/reporting/multi-year-period";
import { annualFixture } from "./-history/annual-history.test-support";
import { selectGroceries } from "./-history/card.story-helpers";
import type { LoadReportHistory } from "./-history/use-report-history";

import { reportPageStoryMeta } from "./-page-view.story-meta";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/Complete Years",
  globals: { language: "en", locale: "en-US" },
};
export default meta;
type Story = StoryObj<typeof meta>;

async function choose(element: HTMLElement, label: string, name: string) {
  const canvas = within(element);
  await userEvent.click(await canvas.findByRole("combobox", { name: label }));
  await userEvent.click(
    await within(element.ownerDocument.body).findByRole("option", { name }),
  );
}

async function browse(element: HTMLElement, span: YearSpan) {
  await userEvent.click(within(element).getByTestId("period-picker-trigger"));
  const body = within(element.ownerDocument.body);

  return body.findByRole("button", {
    name: "Last " + span + " Complete Years",
  });
}

const load = fn<LoadReportHistory>(async ({ data }) => {
  const { batch } = annualFixture(data.pageSize);
  return {
    ...batch,
    referenceCurrency: "EUR",
    scopeSelection: {
      ...batch.scopeSelection,
      expenses: data.expenseScope ?? "total",
    },
    points: batch.points.map((point) => ({ ...point, expenses: 7200 })),
  };
});

export const GroceryWalkthrough: Story = {
  name: "Average to Actuals Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...reportPageStoryMeta.args.overview,
      minBookingDate: "2010-01-01",
    },
    loadHistory: load,
    loadBreakdownAverages: fn(),
    loadBreakdownComparisons: fn(),
    loadFundTransactions: fn(),
    onFundTransaction: fn(),
  },
  render: (args) => <Picker args={args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const preset = await browse(canvasElement, 5);
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.click(preset);
    await expect(
      await canvas.findByRole("heading", { name: "2021–2025" }),
    ).toBeVisible();
    const show = () => canvas.getByRole("combobox", { name: "Show As" });
    await expect(show()).toHaveValue("Annual Average");
    const history = within(
      await canvas.findByRole("region", { name: "Yearly History" }),
    );
    await history.findByText("Annual Average (2021–2025 · 5 Years)");
    await selectGroceries(history);
    await history.findByRole("group", {
      name: "Expenses / Food / Groceries (2021–2025)",
    });
    await userEvent.dblClick(canvas.getByTestId("period-breakdown-chart"));
    const analysis = within(canvas.getByTestId("period-analysis-section"));
    await expect(await analysis.findByText("Food")).toBeVisible();
    await choose(canvasElement, "Show As", "Monthly Average");
    await expect(analysis.getByText("Food")).toBeVisible();
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveTextContent("€600.00");
    await expect(history.getByText("€7,200.00")).toBeVisible();
    const chartType = () =>
      within(canvas.getByLabelText("Breakdown Chart Type"));
    await userEvent.click(chartType().getByRole("radio", { name: "Table" }));
    const table = within(canvas.getByTestId("period-breakdown-table"));
    const row = (await table.findByText("Groceries")).closest<HTMLElement>(
      ".ag-row",
    )!;
    const amount = within(row).getByRole("button", {
      name: /€600.00.*€36,000.00 over 60 months/,
    });
    const cell = amount.closest<HTMLElement>('[role="gridcell"]')!;
    cell.focus();
    await expect(cell).toHaveFocus();
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      "€36,000.00 over 60 months",
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("tooltip")).toBeNull());
    await userEvent.pointer([
      { keys: "[TouchA>]", target: amount },
      { keys: "[/TouchA]" },
    ]);
    await expect(await body.findByRole("tooltip")).toHaveTextContent(
      "€36,000.00 over 60 months",
    );
    await choose(canvasElement, "Group Accounts By", "Asset Class");
    await choose(canvasElement, "Show As", "Total");
    await waitFor(() =>
      expect(within(row).getByRole("button")).toHaveTextContent("€36,000.00"),
    );
    await expect(load).toHaveBeenCalledTimes(2);
    await expect(args.onPeriodChange).toHaveBeenCalledTimes(1);
    await expect(args.loadFundTransactions).not.toHaveBeenCalled();
    await expect(args.loadBreakdownAverages).not.toHaveBeenCalled();
    await expect(args.loadBreakdownComparisons).not.toHaveBeenCalled();
    await userEvent.dblClick(table.getByText("Groceries"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "groceries",
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Back" }));
    await waitFor(() => expect(show()).toHaveValue("Total"));
    await expect(
      canvas.getByRole("combobox", { name: "Group Accounts By" }),
    ).toHaveValue("Asset Class");
    await expect(
      chartType().getByRole("radio", { name: "Table" }),
    ).toBeChecked();
    await userEvent.click(chartType().getByRole("radio", { name: "Bar" }));
    await expect(
      await within(canvas.getByTestId("period-analysis-section")).findByText(
        "Food",
      ),
    ).toBeVisible();
  },
};

function fixedSpan(span: 3 | 10): Story {
  const { overview, batch } = annualFixture(span, span);
  return {
    name: span + " Years Requests Interaction Test",
    tags: ["regression", "!autodocs"],
    args: {
      overview,
      selectedPeriodValue: overview.selectedPeriodValue,
      loadHistory: fn(async () => batch),
      loadBreakdownComparisons: fn(),
      loadBreakdownAverages: fn(),
      loadFundTransactions: fn(),
      onFundTransaction: fn(),
      onPeriodChange: fn(),
    },
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement);
      const history = within(
        await canvas.findByRole("region", { name: "Yearly History" }),
      );
      await history.findByText(
        "Annual Average (" +
          overview.selectedPeriodLabel +
          " · " +
          span +
          " Years)",
      );
      const funds = within(canvas.getByTestId("flow-of-funds"));
      await userEvent.click(funds.getByText("Cash"));
      await userEvent.click(funds.getByText("Table"));
      await choose(canvasElement, "Show As", "Monthly Average");
      await expect(
        canvas.getByTestId("period-stat-card-expenses"),
      ).toHaveTextContent(span === 3 ? "33.33" : "10.00");
      await expect(funds.getByText(/Period Totals · /)).toBeVisible();
      await expect(funds.getByText(/11,000.00/)).toBeVisible();
      await expect(
        funds.getAllByRole("button", {
          name:
            span === 3
              ? /58.33.*2,100.00 over 36 months/
              : /17.50.*2,100.00 over 120 months/,
        })[0],
      ).toBeVisible();
      await choose(canvasElement, "Show As", "Total");
      await expect(
        canvas.getByTestId("period-stat-card-expenses"),
      ).toHaveTextContent("1,200.00");
      await expect(args.loadHistory).toHaveBeenCalledTimes(1);
      await expect(args.loadHistory).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            annualReport: true,
            pageSize: span,
            before: "2026",
          }),
        }),
      );
      for (const request of [
        args.loadBreakdownAverages,
        args.loadBreakdownComparisons,
        args.loadFundTransactions,
        args.onPeriodChange,
      ])
        await expect(request).not.toHaveBeenCalled();
    },
  };
}
export const ThreeYears: Story = fixedSpan(3);
export const TenYears: Story = fixedSpan(10);

export const ShortBook: Story = {
  name: "Available Years Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: groceries(5, 2), selectedPeriodValue: "last-5-years" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("2 of 5 years available"),
    ).toBeVisible();
    await choose(canvasElement, "Show As", "Monthly Average");
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveTextContent("€1,500.00");
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() =>
      expect(
        body.getByRole("button", { name: "All Complete Years" }),
      ).toBeVisible(),
    );
    await expect(
      body.queryByRole("button", { name: "Last 5 Complete Years" }),
    ).toBeNull();
  },
};
export const PinnedYear: Story = {
  name: "Choose an Earlier Range Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    onPeriodChange: fn(),
    overview: groceries(5),
    selectedPeriodValue: "last-5-years",
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(canvasElement).getByTestId("period-picker-trigger"),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Select Another Period" }),
    );
    const yearGrid = within(
      await within(canvasElement.ownerDocument.body).findByTestId(
        "period-year-picker",
      ),
    );
    await expect(yearGrid.getByRole("button", { name: "2026" })).toBeEnabled();
    await expect(args.onPeriodChange).not.toHaveBeenCalled();
    await userEvent.click(yearGrid.getByRole("button", { name: "2024" }));
    await userEvent.click(yearGrid.getByRole("button", { name: "2022" }));
    await userEvent.click(body.getByRole("button", { name: "Apply" }));
    await expect(args.onPeriodChange).toHaveBeenCalledWith("3y-2024");
  },
};
export const OneYear: Story = {
  name: "Single Complete Year Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { overview: groceries(5, 1), selectedPeriodValue: "last-5-years" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const show = canvas.getByRole("combobox", { name: "Show As" });
    await expect(show).toHaveValue("Total");
    await expect(
      canvas.getByText("Annual Average requires two complete years."),
    ).toBeVisible();
    await choose(canvasElement, "Show As", "Monthly Average");
    await expect(
      canvas.getByTestId("period-stat-card-expenses"),
    ).toHaveTextContent("€3,000.00");
  },
};
export const EmptyBook: Story = {
  name: "No Complete Years Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: groceries(5, 0),
    selectedPeriodValue: "last-5-years",
    loadHistory: fn(),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "No complete years yet" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByTestId("period-picker-trigger"));
    await expect(
      within(
        await within(canvasElement.ownerDocument.body).findByTestId(
          "period-quick-picks",
        ),
      ).queryByRole("button", { name: "Last 5 Complete Years" }),
    ).toBeNull();
    await expect(canvas.queryByText("Show As")).toBeNull();
    await expect(args.loadHistory).not.toHaveBeenCalled();
  },
};

function localized(language: string, label: string, monthly: string): Story {
  const overview = groceries(10);
  const german = language === "de";
  return {
    decorators: [
      (Story) => (
        <div style={{ width: 360 }}>
          <Story />
        </div>
      ),
    ],
    globals: {
      language,
      locale: "en-US",
      viewport: { value: "cashfolioMobile", isRotated: false },
    },
    args: {
      overview: {
        ...overview,
        flowOfFunds: {
          ...overview.flowOfFunds,
          all: mixedValuations(20, 80, false),
        },
        stats: { ...overview.stats, gainsLosses: -60 },
        flowValuation: {
          gainsLosses: { total: "partial" },
          expenses: { total: "partial", "account:groceries": "partial" },
          income: { total: "unavailable" },
        },
      },
      selectedPeriodValue: "last-10-years",
    },
    tags: ["regression", "!autodocs"],
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await choose(canvasElement, label, monthly);
      await expect(canvas.getByRole("combobox", { name: label })).toHaveValue(
        monthly,
      );
      await expect(
        canvas.getByTestId("period-stat-card-expenses"),
      ).toHaveAccessibleName(
        language === "de" ? /Unvollständige Daten/ : /Datos parciales/,
      );
      await expect(
        canvas.getByTestId("period-stat-card-expenses"),
      ).toHaveTextContent("€300.00 ⚠");
      await expect(
        canvas.getByTestId("period-stat-card-income"),
      ).toHaveTextContent("—");
      await expect(
        canvas.getByTestId("period-stat-card-assets"),
      ).toHaveTextContent("€310,000.00");
      const funds = within(canvas.getByTestId("flow-of-funds"));
      await userEvent.click(
        funds.getByRole("button", {
          name: german ? "Zahlungsströme erkunden" : "Explorar flujos",
        }),
      );
      const loss = await within(canvasElement.ownerDocument.body).findByRole(
        "menuitem",
        { name: german ? /Nettoverlust/ : /Pérdida neta/ },
      );
      await expect(loss).toHaveAccessibleName(
        german
          ? /Monatsdurchschnitt · 120 Monate.*-€0.50 ⚠ · -€60.00 in 120 Monaten · Unvollständige Daten/
          : /Promedio mensual · 120 meses.*-€0.50 ⚠ · -€60.00 en 120 meses · Datos parciales/,
      );
      await userEvent.click(loss);
      await expect(
        await funds.findByText(
          german
            ? /Verluste -€0.67 ⚠ · -€80.00/
            : /Pérdidas de -€0.67 ⚠ · -€80.00/,
        ),
      ).toBeVisible();
    },
  };
}
export const GermanMobile: Story = localized(
  "de",
  "Anzeigen als",
  "Monatsdurchschnitt",
);
export const SpanishMobile: Story = localized(
  "es",
  "Mostrar como",
  "Promedio mensual",
);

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
              average: 18000,
            },
          ],
        },
      },
    }),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await choose(canvasElement, "Compare With", "Previous Period");
    const card = canvas.getByTestId("period-stat-card-expenses");
    await waitFor(() => expect(card).toHaveTextContent("+€6,000.00 (+100%)"));
    await choose(canvasElement, "Show As", "Monthly Average");
    await waitFor(() => expect(card).toHaveTextContent("+€500.00 (+100%)"));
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
      "500.00",
    );
    await choose(canvasElement, "Show As", "Total");
    await waitFor(() => expect(card).toHaveTextContent("+€18,000.00 (+100%)"));
    await expect(args.loadHistory).toHaveBeenCalledTimes(2);
  },
};
