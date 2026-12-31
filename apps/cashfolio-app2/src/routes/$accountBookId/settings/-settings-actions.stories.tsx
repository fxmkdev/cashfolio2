import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { SettingsActions } from "./-settings-actions";

const meta = {
  title: "Screens/Settings/Actions",
  component: SettingsActions,
  parameters: {
    docs: {
      description: {
        component:
          "Light/Dark variants and any explicit colorScheme parameter override the Theme toolbar for repeatable visual comparison.",
      },
    },
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: "/storybook-book/settings" },
    colorScheme: "light",
  },
  args: {
    accountBookName: "Household",
    onDelete: fn(async (): Promise<void> => undefined),
  },
  render: (args) => (
    <Box p="md">
      <SettingsActions {...args} />
    </Box>
  ),
} satisfies Meta<typeof SettingsActions>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openDeleteDialog(canvasElement: HTMLElement) {
  await userEvent.click(
    within(canvasElement).getByRole("button", { name: "Delete Account Book…" }),
  );
  return within(
    await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "Delete Account Book",
    }),
  );
}

export const Default: Story = {
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const DeleteConfirmation: Story = {
  ...Default,
  args: { viewerCount: 2 },
  name: "Delete Confirmation Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    let dialog = await openDeleteDialog(canvasElement);
    await waitFor(() =>
      expect(dialog.getByText(/remove access for 2 Viewers/)).toBeVisible(),
    );
    await waitFor(() =>
      expect(dialog.getByLabelText("Account Book Name")).toHaveFocus(),
    );
    const deletion = dialog.getByRole("button", {
      name: "Delete Account Book",
    });
    await expect(deletion).toBeDisabled();
    const name = dialog.getByLabelText("Account Book Name");
    await userEvent.type(name, "household");
    await expect(deletion).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, "Household");
    await expect(deletion).toBeEnabled();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect(args.onDelete).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        within(canvasElement).getByRole("button", {
          name: "Delete Account Book…",
        }),
      ).toHaveFocus(),
    );

    dialog = await openDeleteDialog(canvasElement);
    await expect(dialog.getByLabelText("Account Book Name")).toHaveValue("");
    await expect(
      dialog.getByRole("button", { name: "Delete Account Book" }),
    ).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  },
};

export const KeyboardConfirmation: Story = {
  ...Default,
  name: "Keyboard Confirmation Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole("button", {
      name: "Delete Account Book…",
    });
    const body = within(canvasElement.ownerDocument.body);
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = within(
      await body.findByRole("dialog", { name: "Delete Account Book" }),
    );
    await waitFor(() =>
      expect(dialog.getByLabelText("Account Book Name")).toHaveFocus(),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const DeletePending: Story = {
  ...Default,
  name: "Delete Pending Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    let release!: () => void;
    args.onDelete.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const trigger = within(canvasElement).getByRole("button", {
      name: "Delete Account Book…",
    });
    const dialog = await openDeleteDialog(canvasElement);
    const name = dialog.getByLabelText("Account Book Name");
    const cancel = dialog.getByRole("button", { name: "Cancel" });
    const deletion = dialog.getByRole("button", {
      name: "Delete Account Book",
    });
    await userEvent.type(name, "Household");
    await userEvent.click(deletion);
    try {
      await expect(trigger).toBeDisabled();
      await expect(name).toBeDisabled();
      await expect(cancel).toBeDisabled();
      await expect(deletion).toBeDisabled();
      await userEvent.keyboard("{Escape}");
      await expect(cancel).toBeVisible();
      await expect(args.onDelete).toHaveBeenCalledOnce();
    } finally {
      release();
    }
    await waitFor(() => expect(cancel).toBeEnabled());
    await userEvent.click(cancel);
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const Delete: Story = {
  ...Default,
  name: "Delete Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const dialog = await openDeleteDialog(canvasElement);
    await userEvent.type(
      dialog.getByLabelText("Account Book Name"),
      "Household",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Delete Account Book" }),
    );
    await expect(args.onDelete).toHaveBeenCalledOnce();
    await expect(args.onDelete).toHaveBeenCalledWith({
      confirmationName: "Household",
    });
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  },
};

export const DeleteFailureView: Story = {
  args: {
    onDelete: fn(async () => {
      throw new Error("Could not delete account book.");
    }),
    onRefreshConstraints: fn(async () => undefined),
  },
  name: "Delete Failure Playground",
  tags: ["!regression"],
  play: undefined,
};

export const DeleteFailure: Story = {
  ...DeleteFailureView,
  name: "Delete Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const dialog = await openDeleteDialog(canvasElement);
    await userEvent.type(
      dialog.getByLabelText("Account Book Name"),
      "Household",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Delete Account Book" }),
    );
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "The change could not be saved.",
    );
    await expect(args.onRefreshConstraints).toHaveBeenCalledOnce();
    await expect(dialog.getByLabelText("Account Book Name")).toHaveValue(
      "Household",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));

    const reopened = await openDeleteDialog(canvasElement);
    await expect(reopened.queryByRole("alert")).not.toBeInTheDocument();
    await expect(reopened.getByLabelText("Account Book Name")).toHaveValue("");
    await userEvent.click(reopened.getByRole("button", { name: "Cancel" }));
  },
};

export const GermanConfirmation: Story = {
  args: { viewerCount: 2, accountBookName: "Household <A> & B" },
  globals: { language: "de" },
  name: "German Confirmation Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      within(canvasElement).getByRole("button", {
        name: "Kontenbuch löschen…",
      }),
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Kontenbuch löschen" }),
    );
    await waitFor(() =>
      expect(dialog.getByText(/2 Personen den Lesezugriff/)).toBeVisible(),
    );
    await expect(
      dialog.getByText("Household <A> & B", {
        exact: true,
        selector: "strong",
      }),
    ).toBeVisible();
    const input = dialog.getByLabelText("Name des Kontenbuchs");
    const submit = dialog.getByRole("button", { name: "Kontenbuch löschen" });
    await userEvent.type(input, "Haushalt");
    await expect(submit).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, "Household <A> & B");
    await expect(submit).toBeEnabled();
  },
};
