import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within, waitFor, fn } from "storybook/test";
import { I18nextProvider } from "react-i18next";
import { createAppI18n } from "@/i18n";
import { ReportPageView } from "../-page-view";
import type { FundNode } from "@/shared/reporting/flow-of-funds";

import { reportPageStoryMeta } from "../-page-view.story-meta";
import {
  baseOverview,
  STORYBOOK_ACCOUNT_BOOK_ID,
} from "../-page-view.story-fixtures";
import { clickFlow, chooseFlow } from "./flow.story-support";

const meta = { ...reportPageStoryMeta, title: "Screens/Report/Flow of Funds" };
export default meta;
type Story = StoryObj<typeof meta>;

async function selectGrouping(canvasElement: HTMLElement, name: string) {
  await userEvent.click(
    within(canvasElement).getByRole("combobox", { name: "Group Accounts By" }),
  );
  await userEvent.click(
    await within(canvasElement.ownerDocument.body).findByRole("option", {
      name,
    }),
  );
}

export const Explore: Story = {
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    const card = within(element);
    await expect(card.getByText("Net Flow")).toBeVisible();
    element.scrollIntoView({ block: "center" });
    await clickFlow(element, "Income", "firstNode");
    await expect(
      await card.findByText(/Expanded Income|Showing Income/),
    ).toBeVisible();
    await userEvent.click(card.getByText("Collapse All"));
    await expect(
      card.getByRole("button", { name: "Collapse All" }),
    ).toBeDisabled();
    await expect(card.getByRole("radio", { name: "Net" })).toBeChecked();
    await userEvent.click(card.getByText("Exclude"));
    await userEvent.click(card.getByText("Cash"));
    await expect(card.getByText(/Cash includes transfers/)).toBeVisible();
    await userEvent.click(card.getByText("Allocation"));
    await expect(card.getByLabelText("Include Gains/Losses")).toBeChecked();
    await userEvent.click(card.getByText("Include Gains/Losses"));
    await userEvent.click(card.getByText("Table"));
    await expect(
      await card.findByText("Transaction Movement"),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        JSON.parse(
          sessionStorage.getItem(
            "cashfolio:flowOfFunds:" + STORYBOOK_ACCOUNT_BOOK_ID,
          ) ?? "null",
        ),
      ).toMatchObject({
        scope: "cash",
        table: true,
        allocation: true,
        valuations: false,
        valuationMode: "exclude",
      }),
    );
    await userEvent.click(card.getByText("Sources & Uses"));
    await expect(await card.findByText("Counterpart")).toBeInTheDocument();
    await userEvent.click(card.getByText("Chart"));
    await expect(card.getByRole("radio", { name: "Exclude" })).toBeChecked();
    await expect(card.getByText("Closing Balance")).toBeVisible();
  },
};
const loadInvestments = fn(async () => ({ total: 0, rows: [] }));
export const CashGrouping: Story = {
  args: {
    onFundTransaction: fn(),
    loadFundTransactions: loadInvestments,
  },
  play: async ({ args, canvasElement, mount }) => {
    const i18n = createAppI18n("en");
    await mount(
      <I18nextProvider i18n={i18n}>
        <ReportPageView {...args} />
      </I18nextProvider>,
    );
    const canvas = within(canvasElement);
    const card = within(await canvas.findByTestId("flow-of-funds"));
    await userEvent.click(card.getByText("Cash"));
    for (const [language, hint] of [
      ["de", /Nettomittelfluss pro Konto/],
      ["es", /flujo neto de cada cuenta/],
      ["en", /net flow for each account/],
    ] as const) {
      await i18n.changeLanguage(language);
      await expect(await card.findByText(hint)).toBeVisible();
    }
    await selectGrouping(canvasElement, "Asset Class");
    await chooseFlow(canvasElement, /Expand Equities Uses/);
    await expect(
      await card.findByText(/Expanded Equities|Showing Equities/),
    ).toBeVisible();
    await userEvent.click(card.getByText("Table"));
    await expect(await card.findByText("Equities")).toBeVisible();
    const housing = card.getByText("Housing").closest('[role="row"]')!;
    await userEvent.click(housing.querySelector(".ag-group-expanded")!);
    await waitFor(() => expect(card.queryByText("Rent")).toBeNull());
    await selectGrouping(canvasElement, "Account Structure");
    await expect(await card.findByText("Rent")).toBeVisible();
    await expect(await card.findByText("Investments")).toBeVisible();
    await expect(card.queryByText("Equities")).toBeNull();
    await userEvent.click(card.getByText("Chart"));
    await expect(
      card.getByRole("button", { name: "Collapse All" }),
    ).toBeDisabled();
    await selectGrouping(canvasElement, "Asset Class");
    await expect(
      await card.findByText(/Expanded Equities|Showing Equities/),
    ).toBeVisible();
    await userEvent.click(card.getByText("Table"));
    await expect(await card.findByText("Equities")).toBeVisible();
    await expect(card.queryByText("Rent")).toBeNull();
    await userEvent.click(card.getByText("Chart"));
    await chooseFlow(canvasElement, /Expand ETF Uses/);
    await chooseFlow(canvasElement, /Open Brokerage \/ Investments Uses .*400/);
    await expect(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", {
        name: "Brokerage / Investments",
      }),
    ).toBeVisible();
    await expect(loadInvestments).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: "Investments",
          direction: undefined,
        }),
      }),
    );
  },
};

export const Dark: Story = {
  parameters: { colorScheme: "dark" },
  play: async ({ canvasElement }) => {
    await chooseFlow(canvasElement, /Expand Housing/);
    await chooseFlow(canvasElement, /Expand Utilities/);
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await expect(await card.findByText(/Showing Utilities/)).toBeVisible();
  },
};
export const EmptyCash: Story = {
  args: { overview: { ...baseOverview, hasCashAccounts: false } },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await userEvent.click(card.getByText("Cash"));
    await expect(card.getByText(/No accounts are included/)).toBeVisible();
  },
};

const transaction = {
  id: "food",
  date: "2026-02-03T00:00:00.000Z",
  description: "Groceries",
  amount: -1300,
  estimated: false,
};
const onTransaction = fn();
const loadDetails = fn(async () => ({ total: 1, rows: [transaction] }));
export const Transactions: Story = {
  args: {
    onFundTransaction: onTransaction,
    loadFundTransactions: loadDetails,
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await userEvent.click(card.getByText("Table"));
    await userEvent.dblClick(await card.findByText("Food"));
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog"),
    );
    await userEvent.dblClick(await dialog.findByText("Groceries"));
    await expect(loadDetails).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: "Food",
          direction: undefined,
        }),
      }),
    );
    await expect(onTransaction).toHaveBeenCalledWith(
      transaction.id,
      transaction.date,
    );
  },
};

export const BothSides: Story = {
  decorators: [
    (Story) => (
      <div style={{ minWidth: 1180 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    const card = within(element);
    element.scrollIntoView({ block: "center" });
    await chooseFlow(canvasElement, /Expand Income/, true);
    await chooseFlow(canvasElement, /Expand Housing/);
    await expect(
      await card.findByText(/Expanded Income and Housing/),
    ).toBeVisible();
    await chooseFlow(canvasElement, /Expand Utilities/);
    await expect(await card.findByText(/Showing Utilities/)).toBeVisible();
    await userEvent.click(card.getByRole("button", { name: "Up" }));
    await expect(
      await card.findByText(/Expanded Income and Housing/),
    ).toBeVisible();
    await userEvent.click(card.getByText("Table"));
    await userEvent.click(card.getByText("Chart"));
    await expect(
      await card.findByText(/Expanded Income and Housing/),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        JSON.parse(
          sessionStorage.getItem(
            "cashfolio:flowOfFunds:" + STORYBOOK_ACCOUNT_BOOK_ID,
          ) ?? "null",
        ).paths,
      ).toMatchObject({
        "all:inflows": ["income"],
        "all:outflows": ["housing"],
        "all:focus": [],
      }),
    );
  },
};

export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await chooseFlow(canvasElement, /Expand Housing/);
    await expect(await card.findByText(/Showing Housing/)).toBeVisible();
    await chooseFlow(canvasElement, /Expand Utilities/);
    await expect(await card.findByText(/Showing Utilities/)).toBeVisible();
    await userEvent.click(card.getByRole("button", { name: "Up" }));
    await expect(await card.findByText(/Showing Housing/)).toBeVisible();
  },
};

const loadSalary = fn(async () => ({
  total: 1,
  rows: [
    {
      ...transaction,
      id: "salary",
      description: "Monthly Salary",
      amount: 7500,
    },
  ],
}));
export const InflowDetails: Story = {
  args: { onFundTransaction: fn(), loadFundTransactions: loadSalary },
  play: async ({ args, canvasElement, mount }) => {
    const i18n = createAppI18n("en");
    await mount(
      <I18nextProvider i18n={i18n}>
        <div style={{ minWidth: 1100 }}>
          <ReportPageView {...args} />
        </div>
      </I18nextProvider>,
    );
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    await clickFlow(element, "Income", 0.22);
    await expect(
      await within(element).findByText(/Expanded Income/),
    ).toBeVisible();
    await clickFlow(element, "Salary", 0.14);
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog"),
    );
    await expect(await dialog.findByText("Monthly Salary")).toBeVisible();
    await expect(dialog.getByText("Salary · Inflows")).toBeVisible();
    const calls = loadSalary.mock.calls.length;
    await i18n.changeLanguage("de");
    await expect(await dialog.findByText("Salary · Zuflüsse")).toBeVisible();
    await expect(loadSalary).toHaveBeenCalledTimes(calls);
    await expect(loadSalary).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: "Salary",
          direction: "inflows",
          kind: "source",
        }),
      }),
    );
  },
};

export const NoFlows: Story = {
  args: {
    overview: {
      ...baseOverview,
      flowOfFunds: {
        ...baseOverview.flowOfFunds,
        all: {
          ...baseOverview.flowOfFunds.all,
          sources: { accountStructure: [], assetClass: [] },
          valuation: 0,
          movement: 0,
          inflows: 0,
          outflows: 0,
          change: 0,
          opening: 0,
          afterFlow: 0,
          closing: 0,
          allocation: { accountStructure: [], assetClass: [] },
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await expect(
      await card.findByText("No flows for this period."),
    ).toBeVisible();
    await expect(card.getByText("Closing Balance")).toBeVisible();
  },
};

const loadOutflows = fn(async () => ({ total: 1, rows: [transaction] }));
const longName = "Food and Household Supplies for the Entire Family";
const withLongCategoryName = (node: FundNode) =>
  node.id === "Food" ? { ...node, label: longName } : node;
const funds = baseOverview.flowOfFunds;
export const LongCategoryName: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    onFundTransaction: fn(),
    loadFundTransactions: loadOutflows,
    overview: {
      ...baseOverview,
      flowOfFunds: {
        ...funds,
        all: {
          ...funds.all,
          sources: {
            accountStructure:
              funds.all.sources.accountStructure.map(withLongCategoryName),
            assetClass: funds.all.sources.assetClass.map(withLongCategoryName),
          },
        },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await userEvent.click(card.getByText("Table"));
    await expect(await card.findByText(longName)).toBeVisible();
    await selectGrouping(canvasElement, "Asset Class");
    await expect(
      await card.findByText("Cash & Cash Equivalents"),
    ).toBeVisible();
    await userEvent.click(card.getByText("Chart"));
    await chooseFlow(canvasElement, /Open Food and Household Supplies/, true);
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog"),
    );
    await expect(
      await dialog.findByText(longName + " · Outflows"),
    ).toBeVisible();
    await expect(loadOutflows).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          accountId: "Food",
          direction: "outflows",
        }),
      }),
    );
  },
};
