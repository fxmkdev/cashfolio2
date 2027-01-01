import type { Meta, StoryObj } from "@storybook/react-vite";
import { LedgerPageView } from "./page-view";
import { LedgerPageStoryHarness } from "./page-view.story-harness";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import { defaultAssetClassIds } from "@/shared/classification/asset-class";
import { rows } from "./page-view.story-fixtures";
import { ledgerPageStoryMeta } from "./page-view.story-meta";

const meta: Meta<typeof LedgerPageView> = {
  ...ledgerPageStoryMeta,
  title: "Screens/Ledger/Overview",
};
export default meta;
type Story = StoryObj<typeof meta>;

export const HappyPath: Story = {
  render: () => <LedgerPageStoryHarness />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(
      canvas.getByRole("heading", { name: "Checking" }),
    ).toBeVisible();
    await expect(canvas.getByText("Account", { exact: true })).toBeVisible();
    await expect(canvas.getByText("CHF")).toBeVisible();
    await expect(
      canvas.getByTitle("Asset Class: Unclassified"),
    ).toHaveTextContent("Asset Class: Unclassified");
    const metadata = canvas.getByTestId("ledger-header-metadata");
    await expect(metadata).toHaveTextContent(
      "Account Group: Assets / Cash · Asset Class: Unclassified",
    );
    await expect(metadata.textContent?.match(/·/g)).toEqual(["·"]);
    await expect(
      canvas.queryByRole("link", { name: "Accounts" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("link", { name: "Archive" }),
    ).not.toBeInTheDocument();
  },
};

export const RoundedAmounts: Story = {
  render: () => (
    <LedgerPageStoryHarness
      rows={[
        {
          ...rows[0],
          bookingValue: -84.503,
          credit: 84.503,
          exactAmount: "84.503",
          balance: 915.497,
          exactBalance: "915.497",
        },
        { ...rows[1], exactAmount: "1000", exactBalance: "1000" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const cell = (id: string, field: string) =>
      canvasElement.querySelector<HTMLElement>(
        `.ag-row[row-id="${id}"] .ag-cell[col-id="${field}"]`,
      )!;
    // A clipped grid can still pass toBeVisible and accept synthetic hovers.
    const reachableCell = (id: string, field: string) =>
      waitFor(() => {
        const target = cell(id, field);
        target.scrollIntoView({ block: "nearest", inline: "nearest" });
        const { x, y, width, height } = target.getBoundingClientRect();
        const hit = canvasElement.ownerDocument.elementFromPoint(
          x + width / 2,
          y + height / 2,
        );
        expect(target.contains(hit)).toBe(true);
        return target;
      });
    const exact = await reachableCell("booking-1", "balance");
    await expect(getComputedStyle(exact).textDecorationLine).toBe("none");
    for (const [field, value] of [
      ["credit", "84.503"],
      ["balance", "915.497"],
    ] as const) {
      const target = await reachableCell("booking-2", field);
      const style = getComputedStyle(target);
      await expect(style.textDecorationLine).toBe("underline");
      await expect(style.textDecorationStyle).toBe("dotted");
      await userEvent.hover(target);
      await waitFor(
        () => {
          const tooltip = canvasElement.querySelector(".ag-tooltip");
          expect(tooltip).toHaveTextContent(value);
          expect(tooltip).toBeVisible();
        },
        { timeout: 4000 },
      );
      await userEvent.unhover(target);
    }
  },
};

export const ClassifiedAsset: Story = {
  render: () => (
    <LedgerPageStoryHarness
      assetClassId={defaultAssetClassIds.COMMODITIES_AND_PRECIOUS_METALS}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTitle(
        "Asset Class: Commodities & Precious Metals",
      ),
    ).toHaveTextContent("Asset Class: Commodities & Precious Metals");
  },
};

export const TopLevelAccount: Story = {
  render: () => <LedgerPageStoryHarness groupPathSegments={[]} />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByTestId("ledger-header-metadata"),
    ).toHaveTextContent("Account Group: Top Level · Asset Class: Unclassified");
  },
};

export const UnclassifiedLiability: Story = {
  render: () => <LedgerPageStoryHarness accountType={AccountType.BALANCE} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Account", { exact: true })).toBeVisible();
    await expect(
      canvas.getByTitle("Asset Class: Unclassified"),
    ).toHaveTextContent("Asset Class: Unclassified");
  },
};

export const ArchivedClassifiedLiability: Story = {
  render: () => (
    <LedgerPageStoryHarness
      accountType={AccountType.BALANCE}
      accountActive={false}
      assetClassId={defaultAssetClassIds.FIXED_INCOME}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Archived", { exact: true })).toBeVisible();
    await expect(
      canvas.getByTitle("Asset Class: Fixed Income"),
    ).toHaveTextContent("Asset Class: Fixed Income");
    await expect(
      canvas.getByTestId("ledger-header-metadata"),
    ).toHaveTextContent(
      "Account Group: Assets / Cash · Asset Class: Fixed Income",
    );
  },
};

export const EquityWithoutAssetClass: Story = {
  render: () => <LedgerPageStoryHarness accountType={AccountType.EQUITY} />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByTitle(/^Asset Class:/),
    ).not.toBeInTheDocument();
    await expect(
      within(canvasElement).queryByTestId("ledger-header-metadata"),
    ).not.toBeInTheDocument();
  },
};

export const SimpleModalState: Story = {
  render: () => <LedgerPageStoryHarness startWithSimpleModal={true} />,
};

export const SplitModalState: Story = {
  render: () => <LedgerPageStoryHarness startWithSplitModal={true} />,
};

export const EditModalState: Story = {
  render: () => <LedgerPageStoryHarness startWithEditModal={true} />,
};

export const ExpenseCategoryContextView: Story = {
  render: () => (
    <LedgerPageStoryHarness
      accountType={AccountType.EQUITY}
      equitySubtype={EquityAccountSubtype.EXPENSE}
      groupPathSegments={["Household", "Food"]}
      returnTarget={{
        label: "Dashboard",
        href: "/storybook-book/dashboard?period=2026-01",
      }}
    />
  ),
  name: "Expense Category Context Playground",
  tags: ["!regression"],
  play: undefined,
};

export const ExpenseCategoryContext: Story = {
  ...ExpenseCategoryContextView,
  name: "Expense Category Context Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("Expense Category", { exact: true }),
    ).toBeVisible();
    await expect(
      canvas.getByTestId("ledger-header-metadata"),
    ).toHaveTextContent(/^Household \/ Food$/);
    await expect(
      canvas.getByRole("link", { name: "Back to Dashboard" }),
    ).toHaveAttribute("href", "/storybook-book/dashboard?period=2026-01");
    await userEvent.click(
      canvas.getByRole("button", { name: "Switch Category: Groceries" }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search Categories",
    });
    await waitFor(() => expect(search).toHaveFocus());
    await waitFor(() =>
      expect(screen.getByRole("listbox", { name: "Categories" })).toBeVisible(),
    );
    await expect(
      screen.queryByRole("checkbox", { name: /Show Archived/ }),
    ).not.toBeInTheDocument();
    await expect(
      screen.getByRole("option", { name: "Groceries" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.type(search, "Housing / Rent");
    await expect(screen.getByRole("option", { name: "Rent" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(search).not.toBeInTheDocument());
    await userEvent.click(
      canvas.getByRole("button", { name: "Category Actions" }),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("menuitem", { name: "Manage Category" }),
      ).toBeVisible(),
    );
  },
};

export const IncomeCategoryMobile: Story = {
  globals: { viewport: { value: "cashfolioMobile", isRotated: false } },
  render: () => (
    <LedgerPageStoryHarness
      accountType={AccountType.EQUITY}
      equitySubtype={EquityAccountSubtype.INCOME}
      returnTarget={{ label: "Checking", href: "/storybook-book/checking" }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("Income Category", { exact: true }),
    ).toBeVisible();
    await expect(
      canvas.getByTestId("ledger-header-metadata"),
    ).toHaveTextContent(/^Top Level$/);
    await expect(
      canvas.getByRole("link", { name: "Back to Checking" }),
    ).toHaveAttribute("href", "/storybook-book/checking");
  },
};

export const ArchivedCategoryMobile: Story = {
  globals: { viewport: { value: "cashfolioMobile", isRotated: false } },
  render: () => (
    <LedgerPageStoryHarness
      accountType={AccountType.EQUITY}
      equitySubtype={EquityAccountSubtype.EXPENSE}
      accountActive={false}
      groupPathSegments={[
        "Household and Living Expenses",
        "Food and Everyday Essentials",
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Archived", { exact: true })).toBeVisible();
    const path = canvas.getByTestId("ledger-header-metadata");
    await expect(path).toHaveTextContent(
      /^Household and Living Expenses \/ Food and Everyday Essentials$/,
    );
    await expect(path.scrollWidth).toBeLessThanOrEqual(path.clientWidth);
    await userEvent.click(
      canvas.getByRole("button", { name: "Switch Category: Groceries" }),
    );
    const search = await screen.findByRole("combobox", {
      name: "Search Categories",
    });
    await waitFor(() => expect(search).toHaveFocus());
    const toggle = screen.getByRole("checkbox", { name: "Show Archived (1)" });
    await expect(toggle).toBeChecked();
    const current = screen.getByRole("option", { name: /Groceries Archived/ });
    await expect(current).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() =>
      expect(search).toHaveAttribute("aria-activedescendant", current.id),
    );
    await userEvent.keyboard("{Alt>}[KeyA]{/Alt}");
    await expect(toggle).not.toBeChecked();
    await expect(search).toHaveFocus();
    await expect(search).not.toHaveAttribute("aria-activedescendant");
    await expect(current).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(search).not.toBeInTheDocument());
  },
};

export const OpeningBalancesDirectVisitView: Story = {
  render: () => (
    <LedgerPageStoryHarness
      accountType={AccountType.EQUITY}
      equitySubtype={EquityAccountSubtype.OPENING_BALANCES}
      accountActionsDisabled
    />
  ),
  name: "Opening Balances Direct Visit Playground",
  tags: ["!regression"],
  play: undefined,
};

export const OpeningBalancesDirectVisit: Story = {
  ...OpeningBalancesDirectVisitView,
  name: "Opening Balances Direct Visit Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("System Account", { exact: true }),
    ).toBeVisible();
    await expect(
      canvas.queryByTestId("ledger-header-metadata"),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("link", { name: /^Back to/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "Account Actions" }),
    );
    await screen.findByRole("menuitem", { name: "Archive" });
    await expect(
      screen.queryByRole("menuitem", { name: "Manage Category" }),
    ).not.toBeInTheDocument();
  },
};

export const GainLossContextView: Story = {
  render: () => (
    <LedgerPageStoryHarness
      accountType={AccountType.EQUITY}
      equitySubtype={EquityAccountSubtype.GAIN_LOSS}
      returnTarget={{ label: "History", href: "/storybook-book/history" }}
      accountActionsDisabled
    />
  ),
  name: "Gain Loss Context Playground",
  tags: ["!regression"],
  play: undefined,
};

export const GainLossContext: Story = {
  ...GainLossContextView,
  name: "Gain Loss Context Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("System-Managed Category", { exact: true }),
    ).toBeVisible();
    await expect(
      canvas.queryByTestId("ledger-header-metadata"),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "Back to History" }),
    ).toHaveAttribute("href", "/storybook-book/history");
    await userEvent.click(
      canvas.getByRole("button", { name: "Category Actions" }),
    );
    await expect(
      screen.queryByRole("menuitem", { name: "Manage Category" }),
    ).not.toBeInTheDocument();
  },
};
