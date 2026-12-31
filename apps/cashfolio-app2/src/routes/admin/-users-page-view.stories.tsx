import type { Meta, StoryObj } from "@storybook/react-vite";
import { Notifications } from "@mantine/notifications";
import { getGridApi } from "ag-grid-enterprise";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { UserRole } from "@/.prisma-client/enums";
import { expectCenteredRowActionsTrigger } from "@/components/grid/row-actions-menu.story-helpers";
import type { AdminUserListItem } from "@/server/admin-users";
import { AdminUsersPageView } from "./-users-page-view";

const users: AdminUserListItem[] = [
  {
    id: "actor",
    externalId: "actor",
    displayName: "Current Admin",
    email: "admin@example.test",
    username: null,
    avatarUrl: null,
    identityStatus: "available",
    roles: [UserRole.ADMIN],
    deletionPending: false,
    accountBookCount: 1,
    isCurrentUser: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    id: "target",
    externalId: "pending-user",
    displayName: "Pending user",
    email: null,
    username: null,
    avatarUrl: null,
    identityStatus: "missing",
    roles: [UserRole.ADMIN],
    deletionPending: true,
    accountBookCount: 2,
    isCurrentUser: false,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  },
];
const meta = {
  title: "Screens/Admin/Users",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: AdminUsersPageView,
  args: { users, onSubmitRoles: fn(), onDeleteUser: fn(async () => {}) },
  render: (args) => (
    <>
      <Notifications />
      <div style={{ height: 600 }}>
        <AdminUsersPageView {...args} />
      </div>
    </>
  ),
} satisfies Meta<typeof AdminUsersPageView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const PendingDeletion: Story = {
  ...Default,
  name: "Pending Deletion Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByText("Deletion pending")).toBeVisible();
    await expect(canvas.getByText("Admin (inactive)")).toBeVisible();
    const trigger = canvas.getByRole("button", {
      name: "More Actions for Pending user",
    });
    await userEvent.hover(trigger);
    expectCenteredRowActionsTrigger(trigger);
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("menuitem", { name: "Manage Roles" }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(body.getByRole("menuitem", { name: "Manage Roles" }));
    await waitFor(() =>
      expect(body.getByRole("tooltip")).toHaveTextContent(
        "Deletion pending; role changes unavailable",
      ),
    );
    await userEvent.click(
      body.getByRole("menuitem", { name: "Retry Deletion" }),
    );
    const dialog = await body.findByRole("dialog", { name: "Retry Deletion" });
    const controls = within(dialog);
    await waitFor(() =>
      expect(controls.getByText(/Deletion has started/)).toBeVisible(),
    );
    const submit = controls.getByRole("button", { name: "Retry Deletion" });
    await expect(submit).toBeDisabled();
    await userEvent.type(
      controls.getByRole("textbox", { name: "External ID" }),
      "pending-user",
    );
    await userEvent.click(submit);
    await expect(args.onDeleteUser).toHaveBeenCalledWith({
      userId: "target",
      confirmation: "pending-user",
    });
  },
};
export const DeletionFailureView: Story = {
  args: {
    onDeleteUser: fn(async () => {
      throw new Error("Deletion is pending. Retry to finish it.");
    }),
  },
  name: "Deletion Failure Playground",
  tags: ["!regression"],
  play: undefined,
};

export const DeletionFailure: Story = {
  ...DeletionFailureView,
  name: "Deletion Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "More Actions for Pending user",
      }),
    );
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Retry Deletion" }),
    );
    const controls = within(
      await body.findByRole("dialog", { name: "Retry Deletion" }),
    );
    await userEvent.type(
      controls.getByRole("textbox", { name: "External ID" }),
      "pending-user",
    );
    await userEvent.click(
      controls.getByRole("button", { name: "Retry Deletion" }),
    );
    await expect(
      await controls.findByText("Deletion is pending. Retry to finish it."),
    ).toBeVisible();
    await expect(
      controls.getByRole("button", { name: "Retry Deletion" }),
    ).toBeEnabled();
  },
};

export const SelfDeletionDisabled: Story = {
  ...Default,
  name: "Self Deletion Disabled Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: "More Actions for Current Admin",
      }),
    );
    await expect(
      await body.findByRole("menuitem", { name: "Delete" }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(body.getByRole("menuitem", { name: "Delete" }));
    await waitFor(() =>
      expect(body.getByRole("tooltip")).toHaveTextContent(
        "You cannot delete yourself",
      ),
    );
    await userEvent.click(body.getByRole("menuitem", { name: "Manage Roles" }));
    const dialog = await body.findByRole("dialog");
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(dialog.contains(document.activeElement)).toBe(true),
    );
  },
};

async function openRolesFromRowMenu(
  canvasElement: HTMLElement,
  activation: "keyboard" | "pointer",
) {
  const body = within(canvasElement.ownerDocument.body);
  const trigger = await within(canvasElement).findByRole("button", {
    name: "More Actions for Current Admin",
  });
  if (activation === "keyboard") {
    trigger.focus();
    await userEvent.keyboard("{Enter}");
  } else {
    await userEvent.click(trigger);
  }
  await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
  const item = body.getByRole("menuitem", { name: "Manage Roles" });
  if (activation === "keyboard") {
    await userEvent.keyboard("{ArrowDown}");
    await expect(item).toHaveFocus();
    await userEvent.keyboard("{Enter}");
  } else {
    await userEvent.click(item);
  }
  const dialog = await body.findByRole("dialog", { name: "Manage Roles" });
  await waitFor(() => expect(body.queryByRole("menu")).not.toBeInTheDocument());
  await waitFor(() =>
    expect(dialog.contains(document.activeElement)).toBe(true),
  );
  return { trigger, dialog };
}

export const DialogFocusReturn: Story = {
  ...Default,
  name: "Dialog Focus Return Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    await within(canvasElement).findByText("Current Admin");
    const api = getGridApi(canvasElement.querySelector(".ag-root-wrapper"))!;
    api.setColumnWidths([{ key: "roles", newWidth: 220 }]);
    for (const dismissal of ["Escape", "Cancel", "Save"] as const) {
      const { trigger, dialog } = await openRolesFromRowMenu(
        canvasElement,
        dismissal === "Cancel" ? "pointer" : "keyboard",
      );
      if (dismissal === "Escape") {
        await userEvent.keyboard("{Escape}");
      } else {
        await userEvent.click(
          within(dialog).getByRole("button", { name: dismissal }),
        );
      }
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
      expect(api.getColumn("roles")?.getActualWidth()).toBe(220);
      if (dismissal === "Save") {
        await expect(args.onSubmitRoles).toHaveBeenCalledWith({
          userId: "actor",
          roles: [UserRole.ADMIN],
        });
      }
    }
  },
};
