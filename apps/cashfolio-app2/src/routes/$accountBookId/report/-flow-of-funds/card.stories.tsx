import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within, waitFor, fn } from "storybook/test";

import { reportPageStoryMeta } from "../-page-view.story-meta";
import {
  baseOverview,
  STORYBOOK_ACCOUNT_BOOK_ID,
} from "../-page-view.story-fixtures";
const meta = { ...reportPageStoryMeta, title: "Screens/Report/Flow of Funds" };
export default meta;
type Story = StoryObj<typeof meta>;
export const Explore: Story = {
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    const card = within(element);
    await expect(card.getByText("Net Flow")).toBeVisible();
    element.scrollIntoView({ block: "center" });
    const income = await waitFor(async () => {
      const target = element.querySelector<HTMLElement>(
        ".ag-charts-series-area",
      )!;
      const box = target.getBoundingClientRect();
      const coords = {
        clientX: box.left + box.width * 0.22,
        clientY: box.top + box.height * 0.5,
      };
      await userEvent.pointer({ target, coords });
      expect(element.querySelector(".ag-charts-tooltip")).toHaveTextContent(
        "Income",
      );
      return { target, coords };
    });
    await userEvent.pointer({ ...income, keys: "[MouseLeft][MouseLeft]" });
    await userEvent.click(await card.findByText("Up"));
    await userEvent.click(card.getByText("Include Gains/Losses"));
    await userEvent.click(card.getByText("Cash"));
    await expect(card.getByText(/Cash includes transfers/)).toBeVisible();
    await userEvent.click(card.getByText("Allocation"));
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
      }),
    );
    await userEvent.click(card.getByText("Sources & Uses"));
    await expect(await card.findByText("Counterpart")).toBeInTheDocument();
    await userEvent.click(card.getByText("Chart"));
    await expect(card.getByText("Closing Balance")).toBeVisible();
  },
};
export const Dark: Story = { parameters: { colorScheme: "dark" } };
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
  id: "rent",
  date: "2026-02-03T00:00:00.000Z",
  description: "Monthly Rent",
  amount: -1900,
  estimated: false,
};
const onTransaction = fn();
export const Transactions: Story = {
  args: {
    onFundTransaction: onTransaction,
    loadFundTransactions: fn(async () => ({ total: 1, rows: [transaction] })),
  },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await userEvent.click(card.getByText("Table"));
    await userEvent.dblClick(await card.findByText("Housing"));
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog"),
    );
    await userEvent.dblClick(await dialog.findByText("Monthly Rent"));
    await expect(onTransaction).toHaveBeenCalledWith(
      transaction.id,
      transaction.date,
    );
  },
};
