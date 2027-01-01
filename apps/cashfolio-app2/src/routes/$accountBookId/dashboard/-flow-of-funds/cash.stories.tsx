import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within, waitFor, fn } from "storybook/test";
import { I18nextProvider } from "react-i18next";
import { createAppI18n } from "@/i18n";
import { ReportPageView } from "../-page-view";
import { reserveFunds } from "./fixtures";

import { reportPageStoryMeta } from "../-page-view.story-meta";
import { baseOverview } from "../-page-view.story-fixtures";
import { chooseFlow, selectGrouping } from "./flow.story-support";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Flow of Funds",
};
export default meta;
type Story = StoryObj<typeof meta>;

const loadInvestments = fn(async () => ({
  total: 2,
  rows: [
    {
      id: "sale",
      date: "2026-02-05T00:00:00.000Z",
      description: "Sale proceeds",
      amount: 200,
      estimated: false,
    },
    {
      id: "purchase",
      date: "2026-02-03T00:00:00.000Z",
      description: "Share purchase",
      amount: -600,
      estimated: false,
    },
  ],
}));

async function checkInvestmentDetails(canvasElement: HTMLElement) {
  await chooseFlow(canvasElement, /Expand ETF Uses/);
  await chooseFlow(canvasElement, /Open Brokerage \/ Investments Uses .*400/);
  const dialog = within(
    await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "Brokerage / Investments",
    }),
  );
  await expect(await dialog.findByText("Sale proceeds")).toBeVisible();
  await expect(await dialog.findByText("Share purchase")).toBeVisible();
  await expect(loadInvestments).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        accountId: "Investments",
        direction: undefined,
      }),
    }),
  );
}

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
    await checkInvestmentDetails(canvasElement);
  },
};

export const OffsettingCash: Story = {
  args: {
    overview: {
      ...baseOverview,
      flowOfFunds: {
        ...baseOverview.flowOfFunds,
        cash: reserveFunds([{ name: "Reserve", inflows: 500, outflows: 500 }]),
      },
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await userEvent.click(card.getByText("Cash"));
    await expect(await card.findByText(/zero net flow/)).toBeVisible();
    await expect(
      card.queryByRole("button", { name: "Explore Flows" }),
    ).toBeNull();
    await userEvent.click(card.getByText("Table"));
    const row = (await card.findByText("Reserve")).closest('[role="row"]')!;
    await expect(row.querySelector('[col-id="inflows"]')).toHaveTextContent(
      "500",
    );
    await expect(row.querySelector('[col-id="outflows"]')).toHaveTextContent(
      "500",
    );
  },
};
