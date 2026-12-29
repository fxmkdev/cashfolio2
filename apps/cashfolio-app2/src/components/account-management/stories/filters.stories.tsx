import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { AccountFilterHarness } from "./filter-harness";
import { filterRows } from "./filter-fixtures";
import {
  assignmentCheckbox,
  expandAssignmentGroup,
  selectAssignmentAccount,
} from "./interaction-helpers";

const meta: Meta<typeof AccountFilterHarness> = {
  title: "Screens/Accounts/Filters",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: AccountFilterHarness,
};
export default meta;
type Story = StoryObj<typeof meta>;

function row(canvas: HTMLElement, id: string) {
  return canvas.querySelector(`.ag-row:not(.ag-opacity-zero)[row-id="${id}"]`);
}

async function checkbox(popup: HTMLElement, label: string) {
  if (!popup.isConnected)
    throw new Error(`Filter popup closed before selecting ${label}`);
  const text = await within(popup).findByText(label, { exact: true });
  const input = text
    .closest(".ag-set-filter-item")
    ?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  if (!input) throw new Error(`Missing filter checkbox: ${label}`);
  await userEvent.click(input);
}

async function openHierarchy(canvasElement: HTMLElement) {
  await userEvent.click(
    within(canvasElement).getByRole("button", {
      name: "Open Hierarchy Filter",
    }),
  );
  let popup!: HTMLElement;
  await waitFor(() => {
    popup =
      canvasElement.ownerDocument.querySelector<HTMLElement>(".ag-filter")!;
    expect(popup).not.toBeNull();
  });
  await checkbox(popup, "(Select All)");
  await waitFor(() =>
    expect(
      canvasElement.querySelector(
        ".ag-center-cols-container .ag-row:not(.ag-opacity-zero)",
      ),
    ).toBeNull(),
  );
  return popup;
}

async function expandFilterNode(popup: HTMLElement, label: string) {
  const text = await within(popup).findByText(label, { exact: true });
  const icon = text
    .closest(".ag-set-filter-item")
    ?.querySelector(".ag-set-filter-group-closed-icon:not(.ag-hidden)");
  if (!icon) throw new Error(`Missing tree expansion: ${label}`);
  await userEvent.click(icon);
}

export const Default: Story = {
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const ArchivedBalanceWarnings: Story = {
  args: {
    rows: filterRows.map((item) =>
      item.id === "child-chf"
        ? {
            ...item,
            isActive: false,
            balance: -10,
            balanceInReferenceCurrency: -10,
          }
        : item,
    ),
  },
  name: "Archived Balance Warnings Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const warning = (id: string) =>
      row(canvasElement, id)?.querySelector<HTMLElement>(
        "[data-balance-warning]",
      );
    const archiveId = "__archived__:group:nested";
    const collapse = async (id: string) => {
      await userEvent.click(
        row(canvasElement, id)!.querySelector(".ag-group-expanded")!,
      );
      await waitFor(() => expect(warning(id)).toHaveTextContent("2"));
    };
    await waitFor(() => expect(warning("child-chf")).toBeVisible());
    expect(warning("archived-eur")).toBeVisible();
    expect(warning(archiveId)).toBeNull();
    await collapse(archiveId);
    const label = row(canvasElement, archiveId)!.querySelector<HTMLElement>(
      "[data-virtual-archived-label]",
    )!;
    label.focus();
    await userEvent.tab();
    expect(warning(archiveId)).toHaveFocus();
    expect(warning(archiveId)).toHaveAccessibleName(
      "2 archived accounts in this group have a nonzero balance today.",
    );
    await userEvent.tab({ shift: true });
    expect(label).toHaveFocus();
    await collapse("nested");
    await collapse("portfolio");
    await userEvent.click(canvas.getByRole("button", { name: "Filter CHF" }));
    await waitFor(() =>
      expect(warning("portfolio")).toHaveAccessibleName(
        "1 archived account in this group has a nonzero balance today.",
      ),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Filter Mixed USD" }),
    );
    await waitFor(() => expect(warning("portfolio")).toBeNull());
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear Filters" }),
    );
    await waitFor(() => expect(warning("portfolio")).toHaveTextContent("2"));
    for (const id of ["portfolio", "nested", archiveId]) {
      await expandAssignmentGroup(canvasElement, id);
      await waitFor(() => expect(warning(id)).toBeNull());
    }
    await waitFor(() => {
      expect(warning("child-chf")).toBeVisible();
      expect(warning("archived-eur")).toBeVisible();
    });
  },
};

export const AssetClassBranchAndDirectAssignments: Story = {
  ...Default,
  name: "Asset Class Branch And Direct Assignments Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const popup = await openHierarchy(canvasElement);
    await checkbox(popup, "Equities");
    await waitFor(() => {
      expect(row(canvasElement, "direct-usd")).not.toBeNull();
      expect(row(canvasElement, "child-chf")).not.toBeNull();
      expect(row(canvasElement, "archived-eur")).not.toBeNull();
      expect(row(canvasElement, "outside-usd")).toBeNull();
      expect(row(canvasElement, "unclassified-chf")).toBeNull();
    });
    await expandFilterNode(popup, "Equities");
    await checkbox(popup, "Listed Equities");
    await waitFor(() => {
      expect(row(canvasElement, "child-chf")).toBeNull();
      expect(row(canvasElement, "direct-usd")).not.toBeNull();
    });
    await expect(
      within(popup).getByText("Directly Assigned", { exact: true }),
    ).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      canvas.getByRole("button", { name: "Read Filter State" }),
    );
    await expect(canvas.getByTestId("filter-state")).toHaveTextContent(
      '"entity:EQUITIES"',
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Reclassify Child" }),
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Read Filter State" }),
    );
    await expect(canvas.getByTestId("filter-state")).toHaveTextContent(
      '"entity:EQUITIES"',
    );
    await expect(row(canvasElement, "child-chf")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear Filters" }),
    );
    await waitFor(() => expect(row(canvasElement, "child-chf")).not.toBeNull());
    const refreshedPopup = await openHierarchy(canvasElement);
    await expect(
      within(refreshedPopup).getByText("Real Estate", { exact: true }),
    ).toBeVisible();
    await userEvent.type(
      within(refreshedPopup).getByRole("textbox"),
      "unclassified",
    );
    await checkbox(refreshedPopup, "Unclassified");
    await waitFor(() => {
      expect(row(canvasElement, "unclassified-chf")).not.toBeNull();
      expect(row(canvasElement, "direct-usd")).toBeNull();
      expect(row(canvasElement, "child-chf")).toBeNull();
    });
  },
};

export const MixedCurrencyAndBulkSelection: Story = {
  ...Default,
  name: "Mixed Currency And Bulk Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: "Filter Mixed Methods" }),
    );
    await waitFor(() => {
      expect(row(canvasElement, "direct-usd")).not.toBeNull();
      expect(row(canvasElement, "child-chf")).not.toBeNull();
      expect(row(canvasElement, "outside-usd")).toBeNull();
    });
    await userEvent.click(
      canvas.getByRole("button", { name: "Filter Mixed USD" }),
    );
    await waitFor(() => {
      expect(row(canvasElement, "direct-usd")).not.toBeNull();
      expect(row(canvasElement, "child-chf")).toBeNull();
      expect(row(canvasElement, "outside-usd")).toBeNull();
    });
    await selectAssignmentAccount(canvasElement, "portfolio");
    await expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Clear Filters" }),
    );
    await waitFor(() => expect(row(canvasElement, "child-chf")).not.toBeNull());
    await expect(
      assignmentCheckbox(canvasElement, "child-chf"),
    ).not.toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Filter CHF" }));
    await waitFor(() => {
      expect(row(canvasElement, "child-chf")).not.toBeNull();
      expect(row(canvasElement, "unclassified-chf")).not.toBeNull();
      expect(row(canvasElement, "direct-usd")).toBeNull();
    });
    await expect(
      canvas.queryByRole("toolbar", { name: "Selected Account Actions" }),
    ).not.toBeInTheDocument();
  },
};

export const OriginalAccountGroupBranchView: Story = {
  args: { grouping: "assetClass" },
  name: "Original Account Group Branch Playground",
  tags: ["!regression"],
  play: undefined,
};

export const OriginalAccountGroupBranch: Story = {
  ...OriginalAccountGroupBranchView,
  name: "Original Account Group Branch Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const popup = await openHierarchy(canvasElement);
    await checkbox(popup, "Portfolio");
    await waitFor(() => {
      expect(row(canvasElement, "direct-usd")).not.toBeNull();
      expect(row(canvasElement, "child-chf")).not.toBeNull();
      expect(row(canvasElement, "archived-eur")).not.toBeNull();
      expect(row(canvasElement, "outside-usd")).toBeNull();
    });
    await expect(
      within(popup).getByText("Top Level", { exact: true }),
    ).toBeVisible();
    await expect(
      within(popup).queryByText("Empty", { exact: true }),
    ).toBeNull();
  },
};
