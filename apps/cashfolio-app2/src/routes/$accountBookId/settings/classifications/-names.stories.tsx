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
