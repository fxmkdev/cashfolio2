import { Box } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { emptyAccountReturnResult } from "@/shared/accounts/account-returns";
import { bulkRows, groupSelectionRows } from "./assignment-fixtures";
import {
  findVisibleDialog,
  assetClassCell,
  assignmentCheckbox,
  selectAssignmentAccount,
  expandAssignmentGroup,
  showAccountColumn,
} from "./interaction-helpers";
import { AccountsPageStoryHarness } from "./harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AccountsPageView } from "../view";
const meta: Meta<typeof AccountsPageView> = {
  title: "Screens/Accounts/Selection",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: AccountsPageView,
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  render: () => (
    <AccountsPageStoryHarness
      initialMode="active"
      bulkAssignment
      rowsOverride={groupSelectionRows}
    />
  ),
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const ScrolledKeyboardSelection: Story = {
  name: "Narrow Scrolled Keyboard Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  render: () => (
    <Box w={390}>
      <AccountsPageStoryHarness
        initialMode="active"
        bulkAssignment
        expandGroups
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await showAccountColumn(canvasElement, "trackingMethod");
    await waitFor(() =>
      expect(
        canvasElement.querySelector(".ag-grid-viewport")?.scrollLeft,
      ).toBeGreaterThan(0),
    );
    const cell = canvasElement.querySelector(
      '[row-id="account-checking"] [col-id="trackingMethod"]',
    );
    await expect(cell).toBeVisible();
    await userEvent.click(cell!);
    await userEvent.keyboard(" ");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Shift>} {/Shift}");
    await waitFor(() =>
      expect(canvas.getByRole("status")).toHaveTextContent(
        "3 accounts selected",
      ),
    );
  },
};

const onOpenReturn = fn();
export const ReturnKeyboardSelection: Story = {
  name: "Return Cell Keyboard Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  render: () => (
    <Box w={1100}>
      <AccountsPageStoryHarness
        initialMode="active"
        bulkAssignment
        expandGroups
        returnData={{
          referenceCurrency: "CHF",
          startDate: "2024-01-01",
          asOfDate: "2026-01-01",
          rows: [
            { ...emptyAccountReturnResult(false), id: "account-checking" },
            {
              ...emptyAccountReturnResult(),
              id: "account-wallet",
              annualizedMwr: 0.15,
            },
          ],
          total: emptyAccountReturnResult(),
        }}
        onOpenReturn={onOpenReturn}
      />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await showAccountColumn(canvasElement, "account-return");
    const cell = canvasElement.querySelector(
      '[row-id="account-checking"] [col-id="account-return"]',
    );
    await expect(cell).toHaveTextContent("—");
    await userEvent.click(cell!);
    await userEvent.keyboard(" ");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await expect(onOpenReturn).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowDown} ");
    await expect(onOpenReturn).toHaveBeenCalledWith({
      kind: "account",
      id: "account-wallet",
    });
    await expect(
      assignmentCheckbox(canvasElement, "account-wallet"),
    ).not.toBeChecked();
  },
};

export const BulkGroupCheckboxSelection: Story = {
  ...Default,
  name: "Bulk Group Checkbox Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() =>
      expect(assignmentCheckbox(canvasElement, "empty")).toBeDisabled(),
    );
    await showAccountColumn(canvasElement, "assetClass");
    await expect(assetClassCell(canvasElement, "portfolio")).toHaveTextContent(
      "Mixed",
    );
    await userEvent.click(canvas.getByText("Portfolio", { exact: true }));
    await expect(
      canvas.queryByRole("toolbar", { name: "Selected Account Actions" }),
    ).not.toBeInTheDocument();
    await userEvent.keyboard(" ");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "2 accounts selected",
    );
    await expect(assignmentCheckbox(canvasElement, "portfolio")).toBeChecked();
    await expect(canvasElement.querySelector('[row-id="old"]')).toBeNull();
    await expandAssignmentGroup(canvasElement, "portfolio");
    await selectAssignmentAccount(canvasElement, "nested");
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await waitFor(() =>
      expect(
        assignmentCheckbox(canvasElement, "portfolio")?.indeterminate,
      ).toBe(true),
    );
    await selectAssignmentAccount(canvasElement, "account-checking");
    await expect(
      canvas.queryByRole("toolbar", { name: "Selected Account Actions" }),
    ).not.toBeInTheDocument();
    await selectAssignmentAccount(canvasElement, "portfolio");
    await selectAssignmentAccount(canvasElement, "other-group");
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "3 accounts selected",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Set Asset Class" }),
    );
    const dialog = within(await findVisibleDialog(body, "Set Asset Class"));
    await expect(dialog.getByText(/3 accounts \(1 archived\)/)).toBeVisible();
    await userEvent.click(dialog.getByLabelText("Asset Class"));
    await userEvent.click(body.getByRole("option", { name: "Equities" }));
    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(canvas.getByTestId("assignment-account-ids")).toHaveTextContent(
        "account-checking,old,other",
      ),
    );
    await showAccountColumn(canvasElement, "assetClass");
    await waitFor(() =>
      expect(assetClassCell(canvasElement, "portfolio")).toHaveTextContent(
        "Equities",
      ),
    );
    await expect(assetClassCell(canvasElement, "nested")).toHaveTextContent(
      "Equities",
    );
    await expect(
      assetClassCell(canvasElement, "other-group"),
    ).toHaveTextContent("Equities");
    await expect(
      canvas.queryByRole("toolbar", { name: "Selected Account Actions" }),
    ).not.toBeInTheDocument();
  },
};

export const BulkArchivedCheckboxSelection: Story = {
  ...Default,
  name: "Bulk Archived Checkbox Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await selectAssignmentAccount(canvasElement, "__archived__:root");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await expect(
      canvasElement.querySelector('[row-id="closed-child"]'),
    ).toBeNull();
    await selectAssignmentAccount(canvasElement, "__archived__:root");
    await expect(
      canvas.queryByRole("toolbar", { name: "Selected Account Actions" }),
    ).not.toBeInTheDocument();
    await expandAssignmentGroup(canvasElement, "__archived__:root");
    await selectAssignmentAccount(canvasElement, "closed");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await expect(
      assignmentCheckbox(canvasElement, "__archived__:root"),
    ).toBeChecked();
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear Selection" }),
    );
    await expandAssignmentGroup(canvasElement, "portfolio");
    await expandAssignmentGroup(canvasElement, "nested");
    await selectAssignmentAccount(canvasElement, "__archived__:group:nested");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await waitFor(() =>
      expect(
        assignmentCheckbox(canvasElement, "portfolio")?.indeterminate,
      ).toBe(true),
    );
  },
};

export const BulkFilteredGroupCheckboxSelectionView: Story = {
  render: () => (
    <AccountsPageStoryHarness
      initialMode="active"
      bulkAssignment
      expandGroups
      rowsOverride={bulkRows}
    />
  ),
  name: "Bulk Filtered Group Checkbox Selection Playground",
  tags: ["!regression"],
  play: undefined,
};

export const BulkFilteredGroupCheckboxSelection: Story = {
  ...BulkFilteredGroupCheckboxSelectionView,
  name: "Bulk Filtered Group Checkbox Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      canvas.getByRole("button", { name: "Filter to Checking" }),
    );
    await waitFor(() =>
      expect(canvasElement.querySelector('[row-id="old"]')).toBeNull(),
    );
    await selectAssignmentAccount(canvasElement, "portfolio");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear Account Filters" }),
    );
    await waitFor(() =>
      expect(assignmentCheckbox(canvasElement, "old")).not.toBeNull(),
    );
    await expect(assignmentCheckbox(canvasElement, "old")).not.toBeChecked();
    await waitFor(() =>
      expect(
        assignmentCheckbox(canvasElement, "portfolio")?.indeterminate,
      ).toBe(true),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Set Asset Class" }),
    );
    const dialog = within(await findVisibleDialog(body, "Set Asset Class"));
    await expect(dialog.getByText(/1 account \(0 archived\)/)).toBeVisible();
    await userEvent.click(dialog.getByLabelText("Asset Class"));
    await userEvent.click(body.getByRole("option", { name: "Equities" }));
    await userEvent.click(dialog.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(canvas.getByTestId("assignment-account-ids")).toHaveTextContent(
        "account-checking",
      ),
    );
    await showAccountColumn(canvasElement, "assetClass");
    await expect(
      canvasElement.querySelector('[row-id="old"] [col-id="assetClass"]'),
    ).toHaveTextContent("Digital Assets");
  },
};
