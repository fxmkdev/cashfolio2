import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { FundNode } from "@/shared/reporting/flow-of-funds";
import { groceries, Picker } from "./-multi-year.story-fixtures";
import { reportPageStoryMeta } from "./-page-view.story-meta";
import { selectGrouping } from "./-flow-of-funds/flow.story-support";
import { exampleFunds } from "./-flow-of-funds/fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Report/Complete Years/Interactions",
  globals: { language: "en", locale: "en-US" },
};
export default meta;
type Story = StoryObj<typeof meta>;

function keyboard(span: 3 | 5): Story {
  const overview = groceries(span);
  return {
    name: span + " Years Keyboard Interaction Test",
    tags: ["regression", "!autodocs"],
    args: { overview, selectedPeriodValue: overview.selectedPeriodValue },
    render: (args) => <Picker args={args} />,
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement);
      const body = within(canvasElement.ownerDocument.body);
      const trigger = canvas.getByTestId("period-picker-trigger");
      canvas.getByRole("button", { name: "Previous Period" }).focus();
      await userEvent.tab();
      await expect(trigger).toHaveFocus();
      for (const cancel of [true, false]) {
        await userEvent.keyboard("{Enter}");
        const selected = await body.findByRole("button", {
          name: span + " Years",
        });
        await waitFor(() => expect(selected).toHaveFocus());
        await userEvent.tab();
        const next = span === 3 ? 5 : 10;
        const draft = body.getByRole("button", { name: next + " Years" });
        await expect(draft).toHaveFocus();
        await userEvent.keyboard("{Enter}");
        await expect(draft).toHaveFocus();
        await expect(args.onPeriodChange).not.toHaveBeenCalled();
        for (const name of [
          ...(next === 5 ? ["10 Years"] : []),
          "All Time",
          "All Complete Years",
          "Last " + next + " Complete Years",
        ]) {
          await userEvent.tab();
          await expect(body.getByRole("button", { name })).toHaveFocus();
        }
        await userEvent.keyboard(cancel ? "{Escape}" : "{Enter}");
        await waitFor(() => expect(trigger).toHaveFocus());
        await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
        if (cancel) await expect(args.onPeriodChange).not.toHaveBeenCalled();
        else
          await expect(args.onPeriodChange).toHaveBeenCalledWith(
            "last-" + next + "-years",
          );
      }
    },
  };
}
export const ThreeYearsKeyboard = keyboard(3);
export const FiveYearsKeyboard = keyboard(5);

const base = groceries(5);
const all = exampleFunds(false);
const account = all.allocation.accountStructure[0].children[0];
function nested(label: string, leaf: FundNode) {
  const group = {
    ...leaf,
    id: label,
    label,
    target: undefined,
    children: [leaf],
  };
  return [{ ...group, id: "root", label: "Root", children: [group] }];
}
function fundsArgs(allFunds: typeof all) {
  return {
    overview: { ...base, flowOfFunds: { ...base.flowOfFunds, all: allFunds } },
    selectedPeriodValue: base.selectedPeriodValue,
  };
}
function cell(element: HTMLElement, id: string, field: string) {
  return element.querySelector<HTMLElement>(
    '[row-id="' + id + '"] [col-id="' + field + '"]',
  );
}

export const ExpandedAccounts: Story = {
  name: "Account Expansion and Balances Interaction Test",
  tags: ["regression", "!autodocs"],
  args: fundsArgs({
    ...all,
    allocation: {
      accountStructure: nested("Deposits", account),
      assetClass: nested("Currency", account),
    },
  }),
  render: (args) => <Picker args={args} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const card = () => canvas.getByTestId("flow-of-funds");
    const funds = within(card());
    await userEvent.click(funds.getByText("Allocation"));
    await userEvent.click(funds.getByText("Table"));
    async function check(label: string, value: string) {
      await waitFor(() => {
        for (const id of [label, "bank", "total"]) {
          expect(cell(card(), id, "movement")).toHaveTextContent(value);
          expect(cell(card(), id, "opening")).toHaveTextContent("240,800.00");
          expect(cell(card(), id, "closing")).toHaveTextContent("245,000.00");
        }
      });
    }
    for (const [label, unit, value] of [
      ["Deposits", "Monthly Average", "€41.67"],
      ["Currency", "Total", "€2,500.00"],
    ]) {
      if (label === "Currency")
        await selectGrouping(canvasElement, "Asset Class");
      const row = (await within(card()).findByText(label)).closest(".ag-row")!;
      await expect(cell(card(), "bank", "movement")).toBeNull();
      await userEvent.click(
        row.querySelector<HTMLElement>(".ag-group-contracted")!,
      );
      await check(label, label === "Currency" ? "€41.67" : "€500.00");
      await userEvent.click(canvas.getByRole("combobox", { name: "Show As" }));
      await userEvent.click(
        await within(canvasElement.ownerDocument.body).findByRole("option", {
          name: unit,
        }),
      );
      await check(label, value);
    }
    await userEvent.dblClick(within(card()).getByText("Bank"));
    await expect(args.onBreakdownAccountDoubleClick).toHaveBeenCalledWith(
      "bank",
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Back" }));
    await check("Currency", "€2,500.00");
    await selectGrouping(canvasElement, "Account Structure");
    await check("Deposits", "€2,500.00");
  },
};

const unpriced: FundNode = {
  ...account,
  id: "missing",
  movement: 0,
  allocationIssue: "unavailable",
};
const offset: FundNode = {
  ...account,
  id: "offset",
  label: "Offset",
  target: undefined,
  movement: 0,
  allocationIssue: "partial",
  children: [
    { ...account, id: "plus", movement: 50 },
    { ...account, id: "minus", movement: -50 },
    unpriced,
  ],
};
const noBar = [
  offset,
  {
    ...unpriced,
    target: undefined,
    id: "unknown",
    label: "Unknown",
    children: [unpriced],
  },
];
export const MissingMovements: Story = {
  name: "Missing and Offsetting Drills Interaction Test",
  tags: ["regression", "!autodocs"],
  args: fundsArgs({
    ...all,
    allocation: { accountStructure: noBar, assetClass: noBar },
  }),
  play: async ({ canvasElement }) => {
    const funds = within(within(canvasElement).getByTestId("flow-of-funds"));
    await userEvent.click(funds.getByText("Allocation"));
    await userEvent.click(funds.getByText("Include Gains/Losses"));
    for (const grouping of ["Account Structure", "Asset Class"]) {
      if (grouping === "Asset Class")
        await selectGrouping(canvasElement, grouping);
      for (const name of ["Offset", "Unknown"]) {
        await userEvent.click(await funds.findByRole("button", { name }));
        await expect(await funds.findByText("/ " + name)).toBeVisible();
        await userEvent.click(funds.getByText("All Accounts"));
      }
    }
  },
};

function purchase(mixed: boolean): Story {
  const issue = mixed ? "partial" : "unavailable";
  const valuation = mixed ? 10 : 0;
  const usd: FundNode = {
    ...account,
    id: "account:USD",
    label: "USD",
    opening: 0,
    closing: mixed ? 180 : 90,
    change: mixed ? 180 : 90,
    movement: mixed ? 170 : 90,
    availableMovement: mixed ? 80 : 0,
    valuation,
    allocationIssue: issue,
    valuationIssue: issue,
  };
  const skipped: FundNode = {
    ...account,
    id: "skipped",
    movement: 0,
    change: 0,
    valuation: 0,
    sourceIssues: { movement: "unavailable", outflows: "unavailable" },
  };
  const paid = mixed ? 160 : 80;
  const chf = {
    ...account,
    id: "account:CHF",
    label: "CHF",
    opening: paid,
    closing: 0,
    change: -paid,
    movement: -paid,
    valuation: 0,
  };
  const sources: FundNode[] = [skipped];
  if (mixed)
    sources.push({
      ...usd,
      id: "valuation",
      label: "Gains/Losses",
      changeIssue: issue,
      change: valuation,
      movement: 0,
      children: [{ ...usd, change: valuation, movement: 0 }],
    });
  const args = fundsArgs({
    ...all,
    valuation,
    change: valuation,
    movement: 0,
    opening: paid,
    closing: usd.closing,
    afterFlow: paid,
    difference: 10,
    allocationDifference: 10,
    partial: true,
    allocation: { accountStructure: [usd, chf], assetClass: [usd, chf] },
    sources: { accountStructure: sources, assetClass: sources },
  });
  args.overview.stats = {
    ...args.overview.stats,
    gainsLosses: valuation,
    totalReturn: valuation,
  };
  args.overview.flowValuation = {
    gainsLosses: { total: issue, "account:USD": issue },
    totalReturn: { total: issue },
  };
  return {
    name: (mixed ? "Partial" : "Unavailable") + " Purchase Interaction Test",
    tags: ["regression", "!autodocs"],
    args,
    play: async ({ canvasElement }) => {
      const card = within(canvasElement).getByTestId("flow-of-funds");
      const funds = within(card);
      const expected = mixed ? "€2.00 ⚠" : "—";
      if (!mixed)
        await expect(
          within(canvasElement).getByText(
            "Gain/Loss · — · Valuation unavailable",
          ),
        ).toBeVisible();
      await expect(
        funds.getByText(/Gains\/Losses · Annual Average/),
      ).toHaveTextContent(expected);
      await userEvent.click(funds.getByText("Table"));
      for (const id of ["skipped", "account:USD"]) {
        if (id === "account:USD")
          await userEvent.click(funds.getByText("Allocation"));
        await waitFor(() => {
          for (const field of ["valuation", "change"])
            expect(cell(card, "total", field)).toHaveTextContent(expected);
          if (id === "skipped") {
            if (mixed)
              expect(cell(card, "gl:valuation", "valuation")).toHaveTextContent(
                expected,
              );
            expect(cell(card, id, "movement")).toHaveTextContent("—");
            expect(cell(card, id, "change")).toHaveTextContent("—");
          } else
            expect(cell(card, id, "valuation")).toHaveTextContent(expected);
        });
      }
    },
  };
}
export const MissingPurchase = purchase(false);
export const PartialPurchase = purchase(true);

const structure = base.accountBreakdownsByGrouping.accountStructure;
const cash = structure.gainsLossesBreakdown.hierarchy[0];
const zeros = { realizedGainLoss: 0, unrealizedGainLoss: 0, totalGainLoss: 0 };
const children = cash.children.map((child, i) => ({
  ...child,
  ...zeros,
  label: i ? "Offsetting Sales" : "Discarded Exchange",
}));
const missing = children[0],
  priced = children[1];
export const ZeroGains: Story = {
  name: "Unpriced and Measured Zero Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    overview: {
      ...base,
      stats: { ...base.stats, gainsLosses: 0 },
      flowValuation: {
        gainsLosses: {
          total: "partial",
          [cash.id]: "partial",
          [missing.id]: "unavailable",
        },
      },
      accountBreakdownsByGrouping: {
        ...base.accountBreakdownsByGrouping,
        accountStructure: {
          ...structure,
          gainsLossesBreakdown: {
            ...structure.gainsLossesBreakdown,
            ...zeros,
            hierarchy: [{ ...cash, ...zeros, children }],
          },
        },
      },
    },
    selectedPeriodValue: base.selectedPeriodValue,
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: /Cash · Annual Average.*€0.00 ⚠/,
      }),
    );
    for (const [node, name] of [
      [
        missing,
        /Discarded Exchange · Annual Average.*— · Valuation unavailable/,
      ],
      [priced, /Offsetting Sales · Annual Average.*€0.00 · €0.00 over 5 years/],
    ] as const) {
      await userEvent.click(await canvas.findByRole("button", { name }));
      await expect(
        args.onGainLossUnitAccountDoubleClick,
      ).toHaveBeenLastCalledWith(node.account!.id);
    }
    await userEvent.click(
      within(canvas.getByLabelText("Gains/Losses Chart Type")).getByRole(
        "radio",
        { name: "Table" },
      ),
    );
    const table = await canvas.findByTestId(
      "period-gains-losses-breakdown-table",
    );
    await waitFor(() => {
      expect(cell(table, missing.id, "totalGainLoss")).toHaveTextContent("—");
      expect(cell(table, priced.id, "totalGainLoss")).toHaveTextContent(
        "€0.00",
      );
    });
  },
};
