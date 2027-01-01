import type { Meta } from "@storybook/react-vite";
import { expect, fn, screen, waitFor } from "storybook/test";
import { LedgerAccountSwitcher } from "./account-switcher";
import {
  createSwitcherStoryTree,
  switcherStoryAccount,
} from "./account-switcher.story-fixtures";

export const tree = createSwitcherStoryTree();
export const switcherStoryMeta = {
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: LedgerAccountSwitcher,
  args: { account: switcherStoryAccount, tree, onSelectAccount: fn() },
} satisfies Meta<typeof LedgerAccountSwitcher>;

export async function expectClosed() {
  await waitFor(() =>
    expect(
      screen.queryByRole("listbox", { name: "Accounts" }),
    ).not.toBeInTheDocument(),
  );
}

export async function expectOpen() {
  await waitFor(() =>
    expect(screen.getByRole("listbox", { name: "Accounts" })).toBeVisible(),
  );
}
