import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { AccountType } from "@/.prisma-client/enums";
import { buildLedgerAccountSwitcherData } from "./account-switcher-data";
import { LedgerAccountSwitcher } from "./account-switcher";
import {
  expectClosed,
  expectOpen,
  switcherStoryMeta,
} from "./account-switcher.story-support";

const meta: Meta<typeof LedgerAccountSwitcher> = {
  ...switcherStoryMeta,
  title: "Screens/Ledger/Account Switcher",
};
export default meta;
type Story = StoryObj<typeof meta>;

export const SearchArchived: Story = {
  name: "Search Archived Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Switch Account: Checking",
      }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search Accounts",
    });
    await waitFor(() => expect(search).toHaveFocus());
    const toggle = screen.getByRole("checkbox", { name: "Show Archived (2)" });
    await expect(toggle).not.toBeChecked();
    await userEvent.type(search, "Old Bank");
    await expect(screen.getByText("No accounts found")).toBeVisible();
    await userEvent.click(screen.getByText("Show Archived (1)"));
    await expect(toggle).toBeChecked();
    await expect(search).toHaveFocus();
    await expect(search).toHaveValue("Old Bank");
    await expect(
      screen.getByRole("option", { name: /Old Bank Archived/ }),
    ).toHaveAttribute("aria-expanded", "true");
    await expect(
      screen.getByRole("option", { name: /Closed Savings Archived/ }),
    ).toBeVisible();
    await userEvent.keyboard("{ArrowDown}{Alt>}[KeyA]{/Alt}{Enter}");
    await expect(search).not.toHaveAttribute("aria-activedescendant");
    await expect(args.onSelectAccount).not.toHaveBeenCalled();
    await expectOpen();
    await userEvent.click(toggle);
    await expect(search).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(args.onSelectAccount).toHaveBeenCalledWith("closed");
    await expectClosed();
  },
};

export const ArchivedLedgerView: Story = {
  args: { account: { id: "retired", name: "Retired Account" } },
  name: "Archived Ledger Playground",
  tags: ["!regression"],
  play: undefined,
};

export const ArchivedLedger: Story = {
  ...ArchivedLedgerView,
  name: "Archived Ledger Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Retired Account", level: 2 }),
    ).toBeVisible();
    await userEvent.click(
      canvas.getByRole("button", { name: "Switch Account: Retired Account" }),
    );
    await expectOpen();
    const list = screen.getByRole("listbox", { name: "Accounts" });
    const toggle = screen.getByRole("checkbox", { name: /Show Archived/ });
    await expect(toggle).toBeChecked();
    await expect(
      within(list).getByRole("option", { selected: true }),
    ).toHaveAccessibleName("Retired Account Archived");
    await userEvent.click(within(list).getByText("Old Bank"));
    const badges = within(list).getAllByText("Archived");
    await expect(badges).toHaveLength(3);
    const edges = badges.map((badge) => badge.getBoundingClientRect().right);
    await expect(Math.max(...edges) - Math.min(...edges)).toBeLessThan(1);
    await userEvent.click(toggle);
    await expect(
      within(list).queryAllByRole("option", { selected: true }),
    ).toHaveLength(0);
    await expect(
      screen.queryByRole("option", { name: /Retired Account/ }),
    ).not.toBeInTheDocument();
    await expect(args.onSelectAccount).not.toHaveBeenCalled();
    const search = screen.getByRole("combobox", { name: "Search Accounts" });
    await expect(search).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() =>
      expect(search).toHaveAttribute(
        "aria-activedescendant",
        screen.getByRole("option", { name: "Checking" }).id,
      ),
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onSelectAccount).toHaveBeenCalledWith("checking");
    await expect(args.onSelectAccount).toHaveBeenCalledTimes(1);
    await expectClosed();
  },
};

export const NoActiveAccountsView: Story = {
  args: {
    account: { id: "retired", name: "Retired Account" },
    tree: buildLedgerAccountSwitcherData({
      groups: [
        {
          id: "bank",
          name: "Bank",
          parentGroupId: null,
          isActive: true,
          sortOrder: 0,
        },
      ],
      accounts: [
        {
          id: "retired",
          name: "Retired Account",
          groupId: "bank",
          type: AccountType.BALANCE,
          isActive: false,
          sortOrder: 0,
        },
      ],
    }),
  },
  name: "No Active Accounts Playground",
  tags: ["!regression"],
  play: undefined,
};

export const NoActiveAccounts: Story = {
  ...NoActiveAccountsView,
  name: "No Active Accounts Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Switch Account: Retired Account",
      }),
    );
    await expectOpen();
    const toggle = screen.getByRole("checkbox", { name: "Show Archived (1)" });
    await expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    await expect(screen.getByText("No accounts found")).toBeVisible();
    await expect(screen.queryAllByRole("option")).toHaveLength(0);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(args.onSelectAccount).not.toHaveBeenCalled();
    await expect(
      screen.getByRole("combobox", { name: "Search Accounts" }),
    ).not.toHaveAttribute("aria-activedescendant");
    await userEvent.keyboard("{Escape}");
    await expectClosed();
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Switch Account: Retired Account",
      }),
    );
    await expectOpen();
    await expect(
      screen.getByRole("checkbox", { name: "Show Archived (1)" }),
    ).toBeChecked();
    await expect(
      screen.getByRole("option", { selected: true }),
    ).toHaveAccessibleName("Retired Account Archived");
    await userEvent.keyboard("{Escape}");
  },
};
