import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ClassificationsPageView } from "./-page-view";
import {
  managementMeta,
  gridRow,
  rowActions,
} from "./-management-story-fixtures";

const meta = {
  ...managementMeta,
  title: "Screens/Settings/Asset Classes/Overview",
  component: ClassificationsPageView,
} satisfies Meta<typeof ClassificationsPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const HierarchyView: Story = {
  name: "Hierarchy Playground",
  tags: ["!regression"],
  play: undefined,
};

export const Hierarchy: Story = {
  ...HierarchyView,
  name: "Hierarchy Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("treegrid", { name: "Asset Classes" }),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("heading", { name: "Classifications" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("heading", { name: "Asset Class" }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(
        canvasElement.querySelectorAll(
          ".ag-grid-scrolling-container > .ag-row:not(.ag-opacity-zero)",
        ),
      ).toHaveLength(3),
    );
    expect(
      Array.from(
        canvasElement.querySelectorAll(
          ".ag-grid-scrolling-container > .ag-row:not(.ag-opacity-zero)",
        ),
        (row) => row.getAttribute("row-id"),
      ),
    ).toEqual(["equities", "swiss", "cash"]);
    const equities = await gridRow(canvasElement, "equities");
    await expect(
      equities.querySelector('[col-id="accounts"]'),
    ).toHaveTextContent("1 active, 0 archived");
    await expect(equities).toHaveAttribute("aria-expanded", "true");
    const actions = await rowActions(canvasElement, "equities");
    await expect(actions("Delete")).toBeDisabled();
  },
};
export const CreateChild: Story = {
  ...HierarchyView,
  name: "Create Child Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const actions = await rowActions(canvasElement, "equities");
    await userEvent.click(actions("Add Child"));
    const dialog = within(
      await body.findByRole("dialog", { name: "New Asset Class" }),
    );
    await expect(dialog.getByLabelText("Parent Class")).toHaveValue("Equities");
    await userEvent.type(
      dialog.getByRole("textbox", { name: /^Name/ }),
      "International",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        nameAction: "rename",
        id: undefined,
        name: "International",
        parentId: "equities",
      }),
    );
  },
};
export const DeleteAssignedLeaf: Story = {
  ...HierarchyView,
  name: "Delete Assigned Leaf Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const parent = await rowActions(canvasElement, "equities");
    await expect(parent("Delete")).toBeDisabled();
    const actions = await rowActions(canvasElement, "swiss");
    await userEvent.click(actions("Delete"));
    const dialog = within(
      await body.findByRole("dialog", { name: "Delete Asset Class" }),
    );
    await expect(dialog.getByText(/2 active and 1 archived/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Delete" })).toBeDisabled();
    await userEvent.click(dialog.getByLabelText("Replacement Asset Class"));
    await expect(
      body.queryByRole("option", { name: "Swiss Equities" }),
    ).not.toBeInTheDocument();
    await userEvent.click(body.getByRole("option", { name: "Unclassified" }));
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(canvasElement.querySelector('[row-id="swiss"]')).toBeNull(),
    );
  },
};

export const ParentSelectionExcludesSubtree: Story = {
  ...HierarchyView,
  name: "Parent Selection Excludes Subtree Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const actions = await rowActions(canvasElement, "equities");
    await userEvent.click(actions("Edit"));
    const dialog = within(
      await body.findByRole("dialog", { name: "Edit Asset Class" }),
    );
    const parent = dialog.getByLabelText("Parent Class");
    await userEvent.click(parent);
    await expect(body.queryByRole("option", { name: /Equities/ })).toBeNull();
    await expect(
      body.queryByRole("option", { name: "Swiss Equities" }),
    ).toBeNull();
    await userEvent.click(body.getByRole("option", { name: "Cash" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        nameAction: "keep",
        id: "equities",
        parentId: "cash",
      }),
    );
  },
};

export const ClearParentToTopLevel: Story = {
  ...HierarchyView,
  name: "Clear Parent To Top Level Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const actions = await rowActions(canvasElement, "swiss");
    await userEvent.click(actions("Edit"));
    const dialog = within(
      await body.findByRole("dialog", { name: "Edit Asset Class" }),
    );
    const parent = dialog.getByLabelText("Parent Class");
    await expect(parent).toHaveValue("Equities");
    await userEvent.click(
      dialog.getByRole("button", { name: "Clear Parent Class" }),
    );
    await expect(parent).toHaveValue("");
    await expect(parent).toHaveAttribute("placeholder", "Top Level");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        nameAction: "keep",
        id: "swiss",
        parentId: null,
      }),
    );
  },
};

export const NestedParentSelection: Story = {
  ...HierarchyView,
  name: "Nested Parent Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "New Asset Class" }),
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "New Asset Class" }),
    );
    await userEvent.type(
      dialog.getByRole("textbox", { name: /^Name/ }),
      "Pension",
    );
    const parent = dialog.getByLabelText("Parent Class");
    await userEvent.click(parent);
    await userEvent.type(parent, "Equities / Swiss");
    await userEvent.click(body.getByRole("option", { name: "Swiss Equities" }));
    await expect(parent).toHaveValue("Swiss Equities");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        nameAction: "rename",
        id: undefined,
        name: "Pension",
        parentId: "swiss",
      }),
    );
  },
};

export const NestedReplacementSelection: Story = {
  ...HierarchyView,
  args: {
    nodes: meta.args.nodes.map((node) =>
      node.id === "cash" ? { ...node, activeCount: 1 } : node,
    ),
  },
  name: "Nested Replacement Selection Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const actions = await rowActions(canvasElement, "cash");
    await userEvent.click(actions("Delete"));
    const dialog = within(
      await body.findByRole("dialog", { name: "Delete Asset Class" }),
    );
    const replacement = dialog.getByLabelText("Replacement Asset Class");
    await userEvent.click(replacement);
    await userEvent.type(replacement, "Equities / Swiss");
    await userEvent.click(body.getByRole("option", { name: "Swiss Equities" }));
    await expect(replacement).toHaveValue("Swiss Equities");
    await userEvent.click(dialog.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(canvasElement.querySelector('[row-id="cash"]')).toBeNull(),
    );
    await expect(await gridRow(canvasElement, "swiss")).toHaveTextContent(
      "3 active, 1 archived",
    );
  },
};
export const SaveFailurePreservesDraft: Story = {
  ...HierarchyView,
  name: "Save Failure Preserves Draft Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    args.onSave.mockRejectedValueOnce(
      new Error(
        "The selected parent is no longer available. Refresh and choose another parent.",
      ),
    );
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      canvas.getByRole("button", { name: "New Asset Class" }),
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "New Asset Class" }),
    );
    await userEvent.type(
      dialog.getByRole("textbox", { name: /^Name/ }),
      "My Class",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "no longer available",
    );
    await expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveValue(
      "My Class",
    );
    await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
  },
};
export const Edit: Story = {
  ...HierarchyView,
  name: "Edit Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    let actions = await rowActions(canvasElement, "swiss");
    await userEvent.click(actions("Edit"));
    const dialog = within(
      await body.findByRole("dialog", { name: "Edit Asset Class" }),
    );
    const name = dialog.getByRole("textbox", { name: /^Name/ });
    await userEvent.clear(name);
    await userEvent.type(name, "Domestic Equities");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        nameAction: "rename",
        id: "swiss",
        name: "Domestic Equities",
        parentId: "equities",
      }),
    );
    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  },
};
export const Empty: Story = {
  args: { nodes: [] },
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        "There are no asset classes to organize.",
      ),
    ).toBeVisible();
  },
};
export const ExpansionSurvivesRefresh: Story = {
  play: async ({ canvasElement }) => {
    const parent = await gridRow(canvasElement, "equities");
    await userEvent.click(parent.querySelector(".ag-group-expanded")!);
    await waitFor(() =>
      expect(
        canvasElement.querySelector(
          '.ag-row[row-id="swiss"]:not(.ag-opacity-zero)',
        ),
      ).toBeNull(),
    );
    const actions = await rowActions(canvasElement, "equities");
    await userEvent.click(actions("Edit"));
    const body = within(canvasElement.ownerDocument.body);
    const editor = within(
      await body.findByRole("dialog", { name: "Edit Asset Class" }),
    );
    await userEvent.clear(editor.getByRole("textbox", { name: /^Name/ }));
    await userEvent.type(
      editor.getByRole("textbox", { name: /^Name/ }),
      "Equities Updated",
    );
    await userEvent.click(editor.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(
        within(canvasElement).getByText("Equities Updated", { exact: true }),
      ).toBeVisible(),
    );
    await expect(await gridRow(canvasElement, "equities")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(
      canvasElement.querySelector(
        '.ag-row[row-id="swiss"]:not(.ag-opacity-zero)',
      ),
    ).toBeNull();
    const refreshed = await gridRow(canvasElement, "equities");
    await userEvent.click(refreshed.querySelector(".ag-group-contracted")!);
    await waitFor(async () =>
      expect(await gridRow(canvasElement, "swiss")).toBeVisible(),
    );
  },
  name: "Expansion Survives Refresh Interaction Test",
  tags: ["regression", "!autodocs"],
};
export const DeepHierarchy: Story = {
  args: {
    nodes: [
      ...meta.args.nodes,
      {
        id: "grandchild",
        name: "Pension",
        parentId: "swiss",
        usesDefaultName: false,
        sortOrder: 0,
        activeCount: 0,
        archivedCount: 0,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(await gridRow(canvasElement, "grandchild")).toBeVisible();
  },
};
