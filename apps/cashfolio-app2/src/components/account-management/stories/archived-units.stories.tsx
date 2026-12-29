import {
  assetClassRowId,
  unitRowId,
  archivedClassRowId,
} from "../grid/asset-class-tree";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { bulkRows } from "./assignment-fixtures";
import {
  selectAssignmentAccount,
  expandAssignmentGroup,
} from "./interaction-helpers";
import { AccountsPageStoryHarness } from "./harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AccountsPageView } from "../view";

const meta: Meta<typeof AccountsPageView> = {
  title: "Screens/Accounts/Archived Accounts/Units",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: AccountsPageView,
};
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {
  beforeEach: () => {
    sessionStorage.removeItem("storybook:account-grouping:assetClass");
  },
  render: () => (
    <AccountsPageStoryHarness
      initialMode="active"
      initialGrouping="assetClass"
      bulkAssignment
      rememberExpansion
      rowsOverride={bulkRows.map((row) => ({
        ...row,
        ...(row.nodeType === "account" ? { assetClassId: "EQUITIES" } : {}),
        ...(row.id === "old"
          ? {
              unit: "SECURITY" as const,
              currency: null,
              symbol: "AEEM.PA",
              tradeCurrency: "EUR",
            }
          : {}),
      }))}
    />
  ),
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const AssetClassFullyArchivedUnits: Story = {
  ...Default,
  name: "Asset Class Fully Archived Units Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const classId = assetClassRowId("EQUITIES");
    const archiveId = archivedClassRowId(classId);
    const unitId = unitRowId(classId, "SECURITY:AEEM.PA");
    const row = (id: string) =>
      canvasElement.querySelector<HTMLElement>(
        `.ag-row:not(.ag-opacity-zero)[row-id="${id}"]`,
      );
    const warning = (id: string) =>
      row(id)?.querySelector("[data-balance-warning]");
    await waitFor(() =>
      expect(row(archiveId)).toHaveAttribute("aria-expanded", "false"),
    );
    expect(
      row(archiveId)!.querySelector("[data-virtual-archived-label]"),
    ).toHaveTextContent("Archived");
    expect(row(unitId)).toBeNull();
    expect(row("old")).toBeNull();
    expect(warning(archiveId)).toHaveTextContent("1");

    await expandAssignmentGroup(canvasElement, archiveId);
    await waitFor(() =>
      expect(row(unitId)).toHaveAttribute("aria-expanded", "false"),
    );
    expect(row("old")).toBeNull();
    await waitFor(() => expect(warning(archiveId)).toBeNull());
    expect(warning(unitId)).toHaveTextContent("1");
    await selectAssignmentAccount(canvasElement, archiveId);
    expect(await canvas.findByRole("status")).toHaveTextContent(
      "1 account selected",
    );
    await selectAssignmentAccount(canvasElement, archiveId);
    await expandAssignmentGroup(canvasElement, unitId);
    await waitFor(() => expect(row("old")).toHaveTextContent("Old Holding"));
    await waitFor(() => expect(warning(unitId)).toBeNull());
    expect(warning("old")).toHaveAccessibleName(
      "This archived account has a nonzero balance today.",
    );
    expect(row(archivedClassRowId(unitId))).toBeNull();
    await userEvent.click(row(unitId)!.querySelector(".ag-group-expanded")!);
    await waitFor(() => {
      expect(row(unitId)).toHaveAttribute("aria-expanded", "false");
      expect(row("old")).toBeNull();
      expect(warning(unitId)).toHaveTextContent("1");
    });
    await expandAssignmentGroup(canvasElement, unitId);
    await waitFor(() => expect(row("old")).toHaveTextContent("Old Holding"));
    for (const id of [archiveId, unitId])
      expect(
        row(id)!.querySelectorAll('[col-id="actions"] button'),
      ).toHaveLength(0);
  },
};
