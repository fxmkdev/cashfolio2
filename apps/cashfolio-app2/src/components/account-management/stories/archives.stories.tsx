import { useState } from "react";
import { Button, luminance } from "@mantine/core";
import { openRowActionsMenu } from "@/components/grid/row-actions-menu.story-helpers";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { AccountType } from "@/.prisma-client/enums";
import { createGroupRow, createAccountRow } from "./fixtures";
import {
  expandAssignmentGroup,
  findVisibleDialog,
} from "./interaction-helpers";
import { AccountsPageStoryHarness } from "./harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AccountsPageView } from "../view";
const meta: Meta<typeof AccountsPageView> = {
  title: "Screens/Accounts/Archived Accounts/Overview",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: AccountsPageView,
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => <AccountsPageStoryHarness initialMode="archived" />,
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const ArchivedGroups: Story = {
  ...Default,
  name: "Archived Groups Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Show Gain/Loss Details" }),
    );
    const details = await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
      { name: "Gain/Loss Details" },
    );
    expect(details).toHaveTextContent(
      "Totals include active and archived accounts",
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(details).not.toBeVisible());
  },
};

export const ArchivedGroupActions: Story = {
  ...Default,
  name: "Archived Group Actions Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const getWalletRowQueries = async () => {
      const viewport =
        canvasElement.querySelector<HTMLElement>(".ag-grid-viewport");
      if (!viewport)
        throw new Error("Could not resolve the account grid viewport");
      viewport.scrollLeft = 0;
      const walletCell = await canvas.findByText("Wallet", undefined, {
        timeout: 10000,
      });
      const walletRow = walletCell.closest(".ag-row");
      if (!walletRow) throw new Error("Could not resolve Wallet row");
      viewport.scrollLeft = viewport.scrollWidth;
      return openRowActionsMenu(walletRow as HTMLElement);
    };

    let walletRowQueries = await getWalletRowQueries();
    await userEvent.click(
      await walletRowQueries.findByRole("menuitem", { name: "Edit" }),
    );
    const editDialog = await findVisibleDialog(body, "Edit Account");
    await userEvent.click(
      within(editDialog).getByRole("button", { name: "Save" }),
    );
    await waitFor(() => {
      expect(
        body.queryByRole("dialog", { name: "Edit Account" }),
      ).not.toBeInTheDocument();
    });

    walletRowQueries = await getWalletRowQueries();
    await userEvent.click(
      await walletRowQueries.findByRole("menuitem", { name: "Delete" }),
    );
    const deleteDialog = await findVisibleDialog(body, "Delete Account");
    await userEvent.click(
      within(deleteDialog).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => {
      expect(
        body.queryByRole("dialog", { name: "Delete Account" }),
      ).not.toBeInTheDocument();
    });

    walletRowQueries = await getWalletRowQueries();
    await expect(
      walletRowQueries.queryByRole("menuitem", { name: "Reorder Siblings" }),
    ).not.toBeInTheDocument();
  },
};

export const VirtualArchivedAppearanceView: Story = {
  render: () => (
    <AccountsPageStoryHarness
      initialMode="active"
      rowsOverride={[
        createGroupRow({
          id: "real-archived",
          name: "Archived",
          type: AccountType.BALANCE,
          isActive: true,
          sortOrder: 0,
        }),
        createAccountRow({
          id: "closed-wallet",
          name: "Closed wallet",
          type: AccountType.BALANCE,
          isActive: false,
          sortOrder: 1,
          currency: "CHF",
          balance: 0,
          balanceInReferenceCurrency: 0,
        }),
      ]}
    />
  ),
  name: "Virtual Archived Appearance Playground",
  tags: ["!regression"],
  play: undefined,
};

function ArchivedBalanceRefresh() {
  const [balance, setBalance] = useState(0);
  const account = createAccountRow({
    id: "former-savings",
    name: "Former savings account with a name wider than the Name column",
    type: AccountType.BALANCE,
    isActive: false,
    currency: "CHF",
    sortOrder: 0,
    balance,
    balanceInReferenceCurrency: balance,
  });
  return (
    <>
      <Button onClick={() => setBalance(balance ? 0 : 50)}>
        Toggle Balance
      </Button>
      <AccountsPageStoryHarness
        initialMode="active"
        rowsOverride={[{ ...account, openingBalance: 50 }]}
      />
    </>
  );
}

export const RefreshArchivedBalance: Story = {
  render: () => <ArchivedBalanceRefresh />,
  name: "Refresh Archived Balance Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("button", { name: "Toggle Balance" });
    const warning = () =>
      canvas.queryByRole("img", { name: /nonzero balance today/ });
    await canvas.findByText("Archived");
    expect(warning()).toBeNull();
    await userEvent.click(toggle);
    await waitFor(() => expect(warning()).toHaveTextContent("1"));
    expect(canvas.getByText("Archived")).toBeVisible();
    const style = getComputedStyle(warning()!);
    const foreground = luminance(style.color);
    const background = luminance(
      style.getPropertyValue("--mantine-color-body").trim(),
    );
    const contrast =
      (Math.max(foreground, background) + 0.05) /
      (Math.min(foreground, background) + 0.05);
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await expandAssignmentGroup(canvasElement, "__archived__:root");
    const message = "This archived account has a nonzero balance today.";
    const icon = await canvas.findByRole("img", { name: message });
    const cell = icon.closest<HTMLElement>(".ag-cell")!;
    expect(icon.getBoundingClientRect().right).toBeLessThanOrEqual(
      cell.getBoundingClientRect().right,
    );
    cell.focus();
    await userEvent.tab();
    expect(icon).toHaveFocus();
    const body = within(canvasElement.ownerDocument.body);
    expect(await body.findByRole("tooltip")).toHaveTextContent(message);
    await userEvent.click(toggle);
    await waitFor(() => expect(warning()).toBeNull());
    await userEvent.click(toggle);
    expect(await canvas.findByRole("img", { name: message })).toBeVisible();
  },
};

export const VirtualArchivedAppearance: Story = {
  ...VirtualArchivedAppearanceView,
  name: "Virtual Archived Appearance Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findAllByText("Archived", { exact: true });
    const label = canvasElement.querySelector<HTMLElement>(
      "[data-virtual-archived-label]",
    );
    if (!label) throw new Error("Missing virtual Archived label");
    const row = label.closest<HTMLElement>(".ag-row");
    const cell = label.closest<HTMLElement>(".ag-cell");
    if (!row || !cell) throw new Error("Missing Archived row");
    expect(label.querySelector('svg[aria-hidden="true"]')).toHaveAttribute(
      "width",
      "16",
    );
    expect(
      canvasElement.querySelectorAll("[data-virtual-archived-label]"),
    ).toHaveLength(1);
    const numeric = row.querySelector<HTMLElement>(
      '[col-id="balanceInReferenceCurrency"]',
    );
    if (!numeric) throw new Error("Missing reference balance cell");
    expect(getComputedStyle(label).color).not.toBe(
      getComputedStyle(numeric).color,
    );
    const realLabel = canvasElement.querySelector<HTMLElement>(
      '[row-id="real-archived"] .ag-group-value',
    );
    const chevron = row.querySelector<HTMLElement>(".ag-group-contracted");
    if (!realLabel || !chevron) throw new Error("Missing ordinary tree cells");
    expect(realLabel).toHaveTextContent("Archived");
    expect(realLabel.querySelector("svg")).toBeNull();
    expect(getComputedStyle(realLabel).color).toBe(
      getComputedStyle(numeric).color,
    );
    expect(getComputedStyle(chevron).color).toBe(
      getComputedStyle(numeric).color,
    );
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.hover(label);
    expect(await body.findByRole("tooltip")).toHaveTextContent(
      "Archived items grouped automatically. Included in totals.",
    );
    await userEvent.unhover(label);
    cell.focus();
    await userEvent.tab();
    expect(label).toHaveFocus();
    expect(await body.findByRole("tooltip")).toHaveTextContent(
      "Archived items grouped automatically. Included in totals.",
    );
    await userEvent.tab({ shift: true });
    expect(cell).toHaveFocus();
    const expand = row.querySelector<HTMLElement>(".ag-group-contracted");
    if (!expand) throw new Error("Missing Archived expander");
    await userEvent.click(expand);
    await waitFor(() =>
      expect(canvas.getByText("Closed wallet")).toBeVisible(),
    );
  },
};

export const ArchivedGroupsHaveNoChildCreationView: Story = {
  render: () => (
    <AccountsPageStoryHarness initialMode="archived" expandGroups />
  ),
  name: "Archived Groups Have No Child Creation Playground",
  tags: ["!regression"],
  play: undefined,
};

export const ArchivedGroupsHaveNoChildCreation: Story = {
  ...ArchivedGroupsHaveNoChildCreationView,
  name: "Archived Groups Have No Child Creation Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole("treegrid");
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll(".ag-row:not(.ag-opacity-zero)"),
      ).not.toHaveLength(0),
    );
    for (const row of canvasElement.querySelectorAll<HTMLElement>(
      ".ag-row:not(.ag-opacity-zero)",
    )) {
      if (!within(row).queryByRole("button", { name: /^More Actions for / }))
        continue;
      const actions = await openRowActionsMenu(row);
      expect(
        actions.queryByRole("menuitem", { name: /^Add / }),
      ).not.toBeInTheDocument();
    }
  },
};
