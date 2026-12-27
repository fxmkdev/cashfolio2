import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { BookRoleContext } from "@/components/book-role";
import { useState } from "react";
import { createAssetClassStoryApi } from "@/components/hierarchy-organize/asset-class-story-fixtures";
import { defaultAssetClassNodes } from "@/shared/classification/asset-class";
import { ClassificationsPageView } from "./-page-view";
import { gridRow, managementMeta } from "./-management-story-fixtures";

const meta = {
  ...managementMeta,
  title: "Screens/Settings/Asset Classes/Defaults",
  component: ClassificationsPageView,
  tags: ["regression", "!autodocs"],
} satisfies Meta<typeof ClassificationsPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

const classes = defaultAssetClassNodes.map((node) => ({
  ...node,
  activeCount: 0,
  archivedCount: 0,
  nodeType: "assetClass" as const,
}));

async function review(canvasElement: HTMLElement) {
  const button = within(canvasElement).getByRole("button", {
    name: "Review Defaults",
  });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  return within(
    await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "Review Defaults",
    }),
  );
}

export const LegacyBook: Story = {
  name: "Legacy Book Interaction Test",
  args: {
    nodes: classes.filter(
      (node) => !node.parentId && node.id !== "MULTI_ASSET_INVESTMENTS",
    ),
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await review(canvasElement);
    await userEvent.click(
      dialog.getByRole("button", { name: "Add 16 Asset Classes" }),
    );
    await waitFor(() =>
      expect(args.onAddDefaults).toHaveBeenCalledWith(
        expect.arrayContaining(["BANK_DEPOSITS", "MULTI_ASSET_INVESTMENTS"]),
        "0",
      ),
    );
    await waitFor(() =>
      expect(
        within(canvasElement.ownerDocument.body).queryByRole("dialog"),
      ).toBeNull(),
    );
    const complete = await review(canvasElement);
    await expect(
      complete.getByText(/already includes all default asset classes/),
    ).toBeVisible();
  },
};

export const SelectChildren: Story = {
  name: "Select Children Interaction Test",
  args: { nodes: [] },
  play: async ({ canvasElement, args }) => {
    const dialog = await review(canvasElement);
    const check = (name: string) => dialog.getByRole("checkbox", { name });
    await userEvent.click(check("Select All Available Classes"));
    await userEvent.click(check("Listed Equities"));
    await expect(check("Equities")).toBeChecked();
    await userEvent.click(check("Equities"));
    await expect(check("Listed Equities")).not.toBeChecked();
    await userEvent.click(check("Private Equity"));
    await userEvent.click(
      dialog.getByRole("button", { name: "Add 2 Asset Classes" }),
    );
    await waitFor(() =>
      expect(args.onAddDefaults).toHaveBeenCalledWith(
        ["EQUITIES", "PRIVATE_EQUITY"],
        "0",
      ),
    );
    await expect(await gridRow(canvasElement, "PRIVATE_EQUITY")).toHaveClass(
      "ag-row-level-1",
    );
  },
};

export const Conflict: Story = {
  name: "Translated Conflict Interaction Test",
  args: {
    nodes: [
      { ...meta.args.nodes[0], id: "EQUITIES", name: "Shares" },
      { ...meta.args.nodes[2], name: "Immobilien" },
    ],
  },
  play: async ({ canvasElement, args }) => {
    const dialog = await review(canvasElement);
    await expect(
      dialog.getByRole("checkbox", { name: "Real Estate" }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("checkbox", { name: "Direct Property" }),
    ).toBeDisabled();
    await expect(
      dialog.getByText(
        /“Immobilien” is already in use at this level in German/,
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      dialog.getByRole("checkbox", { name: "Select All Available Classes" }),
    );
    const shares = within(dialog.getByRole("group", { name: "Shares" }));
    await userEvent.click(
      shares.getByRole("checkbox", { name: "Listed Equities" }),
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Add 1 Asset Class" }),
    );
    await waitFor(() =>
      expect(args.onAddDefaults).toHaveBeenCalledWith(["LISTED_EQUITIES"], "0"),
    );
    await expect(await gridRow(canvasElement, "LISTED_EQUITIES")).toHaveClass(
      "ag-row-level-1",
    );
  },
};

export const StaleReview: Story = {
  name: "Stale Review Interaction Test",
  args: { nodes: [] },
  render: function Render(args) {
    const [api] = useState(() => createAssetClassStoryApi([]));
    return (
      <ClassificationsPageView
        {...args}
        organizerApi={api}
        onAddDefaults={async (ids, version) => {
          // Another owner added Equities after this preview opened.
          if (version === "0") await api.addDefaults(["EQUITIES"], version);
          await api.addDefaults(ids, version);
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const dialog = await review(canvasElement);
    await userEvent.click(
      dialog.getByRole("button", { name: "Add 24 Asset Classes" }),
    );
    const body = within(canvasElement.ownerDocument.body);
    const updated = within(
      await body.findByRole("dialog", { name: "Review Defaults" }),
    );
    await expect(
      await updated.findByText(/The asset class hierarchy changed/),
    ).toBeVisible();
    await expect(
      updated.queryByRole("checkbox", { name: "Equities" }),
    ).toBeNull();
    await expect(
      updated.getByRole("button", { name: "Add 0 Asset Classes" }),
    ).toBeDisabled();
    await userEvent.click(
      updated.getByRole("checkbox", { name: "Listed Equities" }),
    );
    await userEvent.click(
      updated.getByRole("button", { name: "Add 1 Asset Class" }),
    );
    await expect(await gridRow(canvasElement, "LISTED_EQUITIES")).toHaveClass(
      "ag-row-level-1",
    );
  },
};

export const Viewer: Story = {
  name: "Read-Only Sources Interaction Test",
  globals: { language: "de" },
  decorators: [
    (Story) => (
      <BookRoleContext.Provider value="VIEWER">
        <Story />
      </BookRoleContext.Provider>
    ),
  ],
  args: {
    nodes: [
      classes[0],
      { ...meta.args.nodes[0], id: "EQUITIES", name: "Shares" },
      meta.args.nodes[2],
    ],
  },
  play: async ({ canvasElement }) => {
    const source = async (id: string) =>
      (await gridRow(canvasElement, id)).querySelector('[col-id="source"]');
    await expect(await source("CASH_AND_CASH_EQUIVALENTS")).toHaveTextContent(
      "Standard",
    );
    const customized = await source("EQUITIES");
    await expect(customized).toHaveTextContent("Angepasst");
    await userEvent.hover(customized!);
    await waitFor(
      () =>
        expect(canvasElement.querySelector(".ag-tooltip")).toHaveTextContent(
          "Der Standardname ist „Aktien“.",
        ),
      { timeout: 3000 },
    );
    await expect(await source("cash")).toHaveTextContent("Eigene");
    await expect(
      within(canvasElement).queryByRole("button", { name: "Standards prüfen" }),
    ).toBeNull();
  },
};
