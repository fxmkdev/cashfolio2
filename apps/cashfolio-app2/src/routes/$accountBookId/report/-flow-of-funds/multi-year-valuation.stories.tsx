import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import type { FundNode, FundSummary } from "@/shared/reporting/flow-of-funds";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { groceries } from "../-multi-year.story-fixtures";
import { exampleFunds } from "./fixtures";
import { clickFlow, selectGrouping } from "./flow.story-support";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/Complete Years/Fund Valuations",
  globals: { language: "en", locale: "en-US" },
  decorators: [
    ...reportPageStoryMeta.decorators,
    (Story) => (
      <div style={{ width: 1200 }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof reportPageStoryMeta.component>;
export default meta;
type Story = StoryObj<typeof meta>;
const book = groceries(5);
const unpriced: FundNode = {
  id: "missing",
  label: "Missing",
  opening: 80,
  closing: 0,
  inflows: 0,
  outflows: 0,
  change: 0,
  movement: 0,
  valuation: 0,
  valuationIssue: "unavailable",
  changeIssue: "unavailable",
  children: [],
};
const partial = { valuationIssue: "partial", changeIssue: "partial" } as const;
function groups(rows: FundNode[]) {
  return {
    accountStructure: rows,
    assetClass: rows.map((n) => ({
      ...n,
      id: n.id === "valuation" ? n.id : "class-" + n.id,
    })),
  };
}
function check(card: HTMLElement, id: string, field: string, value: string) {
  const cell = card.querySelector(
    '[row-id="' + id + '"] [col-id="' + field + '"]',
  );
  expect(cell).toHaveTextContent(value);
}

async function tooltip(
  card: HTMLElement,
  label: string,
  detail: string,
  points: [number, number][],
) {
  card.scrollIntoView({ block: "center" });
  await waitFor(
    async () => {
      const target = card.querySelector<HTMLElement>(".ag-charts-series-area")!;
      const box = target.getBoundingClientRect();
      for (const [x, y] of points) {
        await userEvent.pointer({
          target,
          coords: {
            clientX: box.left + box.width * x,
            clientY: box.top + box.height * y,
          },
        });
        const tip = card.querySelector(".ag-charts-tooltip");
        if (tip?.textContent?.includes(label)) break;
      }
      const tip = card.querySelector(".ag-charts-tooltip");
      expect(tip).toHaveTextContent(label);
      expect(tip).toHaveTextContent("Annual Average · 5 years · 2021–2025");
      expect(tip).toHaveTextContent(detail);
    },
    { timeout: 3500 },
  );
}

const priced: FundNode = {
  ...unpriced,
  id: "priced",
  label: "Priced",
  opening: 40,
  closing: 0,
  movement: -45,
  valuation: 5,
  change: -40,
  changeIssue: undefined,
  valuationIssue: undefined,
};
const boundary: FundSummary = {
  ...exampleFunds(true),
  ...partial,
  opening: 120,
  closing: 0,
  inflows: 0,
  outflows: 45,
  sources: groups([
    {
      ...priced,
      ...partial,
      id: "valuation",
      label: "Gains/Losses",
      movement: 0,
      change: 5,
      children: [unpriced, { ...priced, change: 5, movement: 0 }],
    },
  ]),
  valuation: 5,
  movement: -45,
  change: -40,
  partial: true,
  difference: -80,
  afterFlow: 75,
  allocation: groups([
    {
      ...priced,
      ...partial,
      id: "accounts",
      label: "Accounts",
      opening: 120,
      children: [unpriced, priced],
    },
  ]),
};

export const MissingBoundary: Story = {
  name: "Missing Cash Boundary Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: book.selectedPeriodValue,
    overview: { ...book, flowOfFunds: { ...book.flowOfFunds, cash: boundary } },
  },
  play: async ({ canvasElement }) => {
    const element = within(canvasElement).getByTestId("flow-of-funds");
    const card = within(element);
    await userEvent.click(card.getByText("Cash"));
    await userEvent.click(card.getByText("Allocation"));
    await tooltip(
      element,
      "Total Change",
      "-€8.00 ⚠ · -€40.00 over 5 years · Partial Data",
      [
        [0.42, 0.35],
        [0.38, 0.65],
      ],
    );
    await userEvent.click(card.getByText("Table"));
    for (const id of ["accounts", "class-accounts"]) {
      if (id.startsWith("class"))
        await selectGrouping(canvasElement, "Asset Class");
      await waitFor(() => {
        for (const field of ["change", "valuation"])
          check(element, "missing", field, "—");
        for (const row of [id, "total"]) {
          check(element, row, "valuation", "€1.00 ⚠");
          check(element, row, "change", "-€8.00 ⚠");
          check(element, row, "opening", "120.00");
        }
        check(element, "priced", "change", "-€8.00");
      });
    }
  },
};

const idle: FundNode = {
  ...priced,
  id: "idle",
  label: "Idle",
  opening: 80,
  closing: 90,
  valuation: 10,
  movement: 0,
  change: 10,
};
const cash: FundSummary = {
  ...boundary,
  opening: 160,
  closing: 90,
  valuation: 10,
  movement: 0,
  change: 10,
  afterFlow: 160,
  inflows: 0,
  outflows: 0,
  allocation: groups([{ ...unpriced, allocationIssue: "unavailable" }, idle]),
  sources: groups([
    {
      ...idle,
      ...partial,
      id: "valuation",
      label: "Gains/Losses",
      children: [idle, unpriced],
    },
  ]),
};
export const PricedCashGain: Story = {
  name: "Unpriced Net Flow and Priced Gain Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: book.selectedPeriodValue,
    overview: {
      ...book,
      flowValuation: {
        cashFlow: { total: "unavailable" },
        gainsLosses: { total: "unavailable" },
      },
      flowOfFunds: { ...book.flowOfFunds, cash },
    },
  },
  play: async ({ canvasElement }) => {
    const element = within(canvasElement).getByTestId("flow-of-funds");
    const card = within(element);
    await userEvent.click(card.getByText("Cash"));
    const amount = "€2.00 ⚠ · €10.00 over 5 years · Partial Data";
    for (const mode of ["Net", "Gross"]) {
      if (mode === "Gross") await userEvent.click(card.getByText(mode));
      await tooltip(element, "Increase", amount, [[0.75, 0.5]]);
      await tooltip(element, mode === "Net" ? "Net Gain" : "Gains", amount, [
        [0.25, 0.5],
      ]);
    }
    await userEvent.click(card.getByText("Exclude"));
    await expect(
      await card.findByText("No flows for this period."),
    ).toBeVisible();
    await userEvent.click(card.getByText("Table"));
    for (const grouping of ["Account Structure", "Asset Class"]) {
      if (grouping === "Asset Class")
        await selectGrouping(canvasElement, grouping);
      for (const id of [
        "gl:valuation",
        grouping === "Asset Class" ? "class-idle" : "idle",
      ]) {
        if (id !== "gl:valuation")
          await userEvent.click(card.getByText("Allocation"));
        await waitFor(() => {
          check(element, "total", "movement", "—");
          for (const field of ["valuation", "change"]) {
            check(element, "total", field, "€2.00 ⚠");
            check(element, id, field, "€2.00");
          }
        });
      }
      await userEvent.click(card.getByText("Sources & Uses"));
    }
  },
};

export const FocusedValuation: Story = {
  ...PricedCashGain,
  name: "Focused Cash Valuation Unit Interaction Test",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const element = canvas.getByTestId("flow-of-funds");
    const card = within(element);
    await userEvent.click(card.getByText("Cash"));
    await userEvent.click(card.getByText("Gross"));
    element.scrollIntoView({ block: "center" });
    await clickFlow(element, "Gains Sources", "firstNode", 0, 2);
    await expect(
      await card.findByText(
        /Gains · Annual Average · 5 years.*€2.00 ⚠ · €10.00 over 5 years · Partial Data/,
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("combobox", { name: "Show As" }));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole("option", {
        name: "Monthly Average",
      }),
    );
    await expect(
      await card.findByText(
        /Gains · Monthly Average · 60 months.*€0.17 ⚠ · €10.00 over 60 months · Partial Data/,
      ),
    ).toBeVisible();
    await expect(card.getByText(/Showing Gains/)).toBeVisible();
  },
};
const sender: FundNode = {
  ...unpriced,
  id: "sender",
  label: "Sender",
  allocationIssue: "partial",
  availableMovement: -40,
  availableChange: -40,
  changeIssue: "partial",
};
const clearing: FundNode = {
  ...sender,
  id: "clearing",
  label: "Clearing",
  opening: 0,
  availableMovement: 45,
  availableChange: 45,
};
const all: FundSummary = {
  ...boundary,
  opening: 80,
  outflows: 0,
  afterFlow: 80,
  sources: groups([]),
  valuation: 0,
  change: 0,
  movement: 0,
  changeIssue: undefined,
  valuationIssue: "unavailable",
  allocation: groups([
    {
      ...sender,
      id: "transit",
      label: "Transit",
      availableMovement: 5,
      availableChange: 5,
      children: [sender, clearing],
    },
  ]),
};
export const ClearingChanges: Story = {
  name: "Available Clearing Change Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    selectedPeriodValue: book.selectedPeriodValue,
    overview: {
      ...book,
      flowValuation: {
        gainsLosses: { total: "unavailable" },
        totalReturn: { total: "unavailable" },
      },
      flowOfFunds: { ...book.flowOfFunds, all },
    },
  },
  play: async ({ canvasElement }) => {
    const element = within(canvasElement).getByTestId("flow-of-funds");
    const card = within(element);
    await userEvent.click(card.getByText("Allocation"));
    await tooltip(
      element,
      "Total Change",
      "€1.00 ⚠ · €5.00 over 5 years · Partial Data",
      [
        [0.4, 0.35],
        [0.5, 0.65],
      ],
    );
    await userEvent.click(card.getByText("Table"));
    for (const id of ["transit", "class-transit"]) {
      if (id.startsWith("class"))
        await selectGrouping(canvasElement, "Asset Class");
      await waitFor(() => {
        check(element, "sender", "change", "-€8.00 ⚠");
        check(element, "clearing", "change", "€9.00 ⚠");
        check(element, id, "change", "€1.00 ⚠");
        check(element, "total", "change", "—");
      });
    }
  },
};
