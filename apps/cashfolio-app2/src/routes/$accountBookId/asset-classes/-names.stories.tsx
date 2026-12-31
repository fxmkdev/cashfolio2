import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { createAssetClassStoryApi } from "@/components/hierarchy-organize/asset-class-story-fixtures";
import { select } from "@/components/hierarchy-organize/story-harness";
import { classIssue } from "@/shared/classification/classification-errors";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
  ClassificationsPageView,
  type ClassificationsPageProps,
} from "./-page-view";
import {
  managementMeta,
  gridRow,
  rowActions,
} from "./-management-story-fixtures";

const meta = {
  ...managementMeta,
  title: "Screens/Settings/Asset Classes/Names",
  component: ClassificationsPageView,
} satisfies Meta<typeof ClassificationsPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

const defaultEquities = {
  ...meta.args.nodes[0],
  id: "EQUITIES",
  usesDefaultName: true,
};
export const GermanDefaultName: Story = {
  name: "German Default Name Interaction Test",
  globals: { language: "de" },
  tags: ["regression", "!autodocs"],
  args: { nodes: [defaultEquities, meta.args.nodes[2]] },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const edit = async () => {
      await userEvent.click(
        await canvas.findByRole("button", { name: "Aktien – Bearbeiten" }),
      );
      return within(
        await body.findByRole("dialog", { name: "Anlageklasse bearbeiten" }),
      );
    };
    const editor = await edit();
    await expect(
      editor.getByRole("radio", { name: "Standardname" }),
    ).toBeChecked();
    await userEvent.click(editor.getByRole("radio", { name: "Eigener Name" }));
    await expect(editor.getByRole("textbox", { name: /^Name/ })).toHaveValue(
      "Aktien",
    );
    await userEvent.click(editor.getByRole("button", { name: "Speichern" }));
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await expect(args.onSave).toHaveBeenLastCalledWith({
      id: "EQUITIES",
      nameAction: "rename",
      name: "Aktien",
      parentId: null,
    });
    const restore = await edit();
    await userEvent.click(
      restore.getByRole("radio", { name: "Standardnamen wiederherstellen" }),
    );
    await userEvent.click(restore.getByLabelText("Übergeordnete Anlageklasse"));
    await userEvent.click(await body.findByRole("option", { name: "Cash" }));
    await userEvent.click(restore.getByRole("button", { name: "Speichern" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenLastCalledWith({
        id: "EQUITIES",
        nameAction: "restore",
        parentId: "cash",
      }),
    );
    await waitFor(async () =>
      expect(await gridRow(canvasElement, "EQUITIES")).toHaveClass(
        "ag-row-level-1",
      ),
    );
  },
};

export const CustomTranslations: Story = {
  name: "Custom Name Translations Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { nodes: [defaultEquities, meta.args.nodes[2]] },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      (await rowActions(canvasElement, "EQUITIES"))("Edit"),
    );
    const editor = within(
      await body.findByRole("dialog", { name: "Edit Asset Class" }),
    );
    const trigger = () =>
      editor.queryByRole("button", { name: "Translations" });
    await expect(trigger()).toBeNull();
    const custom = editor.getByRole("radio", { name: "Custom Name" });
    await userEvent.click(custom);
    await userEvent.click(editor.getByRole("button", { name: "Translations" }));
    await userEvent.click(
      await body.findByRole("button", { name: "Add Translation" }),
    );
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Deutsch" }),
    );
    const german = await body.findByRole("textbox", { name: "Deutsch" });
    await waitFor(() => expect(german).toHaveFocus());
    await userEvent.type(german, "Cash");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(german).not.toBeInTheDocument());
    await userEvent.click(editor.getByRole("radio", { name: "Default Name" }));
    await expect(trigger()).toBeNull();
    await userEvent.click(custom);
    await expect(trigger()).toHaveTextContent("1");
    const save = editor.getByRole("button", { name: "Save" });
    await userEvent.click(save);
    const invalid = await body.findByRole("textbox", { name: "Deutsch" });
    await waitFor(() => expect(invalid).toHaveFocus());
    await expect(invalid).toHaveAttribute("aria-invalid", "true");
    await userEvent.clear(invalid);
    await userEvent.type(invalid, "Aktienfonds");
    await userEvent.click(save);
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        id: "EQUITIES",
        nameAction: "rename",
        name: "Equities",
        parentId: null,
        nameTranslations: { de: "Aktienfonds" },
      }),
    );
  },
};

export const GermanReplacement: Story = {
  name: "German Replacement Interaction Test",
  globals: { language: "de" },
  tags: ["regression", "!autodocs"],
  args: {
    nodes: [
      defaultEquities,
      { ...meta.args.nodes[1], parentId: "EQUITIES" },
      { ...meta.args.nodes[2], name: "Aktien" },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Aktien löschen" }),
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Anlageklasse löschen" }),
    );
    const input = dialog.getByLabelText("Ersatz für die Anlageklasse");
    await userEvent.click(input);
    const option = await body.findByRole("option", {
      name: "Aktien (Equities)",
    });
    await expect(option).toHaveTextContent("Aktien (Equities)");
    await expect(body.queryByRole("option", { name: "Aktien" })).toBeNull();
    await userEvent.type(input, "Aktien (Equities) / Swiss");
    await expect(
      await body.findByRole("option", { name: "Swiss Equities" }),
    ).toBeVisible();
  },
};

export const TranslatedNameConflict: Story = {
  name: "Conflict in Another Language Interaction Test",
  tags: ["regression", "!autodocs"],
  args: { nodes: [defaultEquities, meta.args.nodes[2]] },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const actions = await rowActions(canvasElement, "cash");
    await userEvent.click(actions("Edit"));
    const editor = within(
      await body.findByRole("dialog", { name: "Edit Asset Class" }),
    );
    const field = editor.getByRole("textbox", { name: /^Name/ });
    await userEvent.clear(field);
    await userEvent.type(field, "Aktien");
    await userEvent.click(editor.getByRole("button", { name: "Save" }));
    await expect(
      await editor.findByText(/“Equities” appears as “Aktien” in German/),
    ).toBeVisible();
    await expect(args.onSave).not.toHaveBeenCalled();
    await expect(field).toHaveValue("Aktien");
  },
};

const submittedParent = fn<(id: string | null) => void>();
function staleMoveRender(change: "rename" | "delete") {
  return function Render(args: ClassificationsPageProps) {
    const [api] = useState(() => {
      const api = createAssetClassStoryApi(
        args.nodes.map((node) => ({
          ...node,
          nodeType: "assetClass" as const,
        })),
      );
      const move = api.move;
      api.move = async (request, version) => {
        submittedParent(request.parentId);
        if (version === "0") {
          if (change === "delete") {
            await api.delete(
              { id: defaultEquities.id, nodeType: "assetClass" },
              { replacementId: null, deleteRevision: version },
            );
          } else {
            await api.save({
              id: "swiss",
              nameAction: "rename",
              name: "Aktien (Equities)",
              parentId: null,
            });
          }
          throw classIssue("assetClassStale");
        }
        return move(request, version);
      };
      return api;
    });
    return <ClassificationsPageView {...args} organizerApi={api} />;
  };
}

async function submitStaleMove(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  submittedParent.mockClear();
  await select(canvasElement, "cash");
  await userEvent.click(
    within(canvas.getByRole("toolbar")).getByRole("button", {
      name: "Verschieben nach…",
    }),
  );
  const dialog = within(
    await body.findByRole("dialog", { name: "Verschieben nach…" }),
  );
  const destination = () => dialog.getByLabelText("Ziel");
  const moveButton = () => dialog.getByRole("button", { name: "Verschieben" });
  await userEvent.click(destination());
  await userEvent.click(
    await body.findByRole("option", { name: "Aktien (Equities)" }),
  );
  await expect(destination()).toHaveValue("Aktien (Equities)");
  await userEvent.click(moveButton());
  await dialog.findByText(/Die Hierarchie der Anlageklassen hat sich geändert/);
  return { body, destination, moveButton };
}

export const GermanMoveDestinationRefresh: Story = {
  name: "German Move Destination Refresh Interaction Test",
  globals: { language: "de" },
  tags: ["regression", "!autodocs"],
  args: {
    nodes: [
      defaultEquities,
      { ...meta.args.nodes[1], parentId: null, name: "Aktien", sortOrder: 1 },
      { ...meta.args.nodes[2], sortOrder: 2 },
    ],
  },
  render: staleMoveRender("rename"),
  play: async ({ canvasElement }) => {
    const { body, destination, moveButton } =
      await submitStaleMove(canvasElement);
    await waitFor(() => expect(destination()).toHaveValue("Aktien"));
    await userEvent.click(moveButton());
    await waitFor(() => expect(body.queryByRole("dialog")).toBeNull());
    await expect(submittedParent.mock.calls).toEqual([
      ["EQUITIES"],
      ["EQUITIES"],
    ]);
  },
};

export const GermanMoveDestinationDeleted: Story = {
  ...GermanMoveDestinationRefresh,
  name: "German Move Destination Deleted Interaction Test",
  render: staleMoveRender("delete"),
  play: async ({ canvasElement }) => {
    const { destination, moveButton } = await submitStaleMove(canvasElement);
    await waitFor(() =>
      expect(destination()).toHaveValue(
        "Aktien (Equities) (nicht mehr verfügbar)",
      ),
    );
    await expect(moveButton()).toBeDisabled();
    await expect(submittedParent.mock.calls).toEqual([["EQUITIES"]]);
  },
};
