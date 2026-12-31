import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  AccountBookShellSmokeHarness,
  resetDesktopRailPreference,
} from "../-route-shell.story-fixtures";
import { SettingsLayout } from "./-settings-layout";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { SettingsPageView } from "./-page-view";
import { Members } from "./-members";
import { SettingsActions } from "./-settings-actions";

type SettingsStoryArgs = ComponentProps<typeof SettingsPageView> &
  Pick<ComponentProps<typeof Members>, "onInvite" | "onRefresh">;

const meta = {
  title: "Screens/Settings/Overview",
  component: SettingsPageView,
  parameters: {
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: "/storybook-book/settings" },
  },
  args: {
    settings: {
      id: "storybook-book",
      name: "Household",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      unitUsage: { currencies: ["CHF"], cryptocurrencies: [] },
    },
    onSubmit: fn(async () => undefined),
    onInvite: fn(async () => "demo-link"),
    onRefresh: fn(async () => undefined),
  },
  loaders: [resetDesktopRailPreference],
  render: ({ onInvite, onRefresh, ...args }) => (
    <AccountBookShellSmokeHarness>
      <SettingsLayout general={<SettingsPageView {...args} />}>
        <Members
          onInvite={onInvite}
          onCancel={fn()}
          onRevoke={fn()}
          onLeave={fn()}
          members={{
            role: "OWNER",
            ownerName: "Alex",
            enabled: true,
            viewers: [{ id: "v", name: "Lea", email: "lea@example.test" }],
            invitations: [],
          }}
          onRefresh={onRefresh}
        />
        <SettingsActions
          accountBookName={args.settings.name}
          viewerCount={1}
          onDelete={fn(async () => undefined)}
        />
      </SettingsLayout>
    </AccountBookShellSmokeHarness>
  ),
} satisfies Meta<SettingsStoryArgs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const General: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Members" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Save Changes" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "Delete Account Book…" }),
    ).toBeVisible();
    await expect(canvas.getByLabelText(/Account Book Name/)).toHaveValue(
      "Household",
    );
  },
};

export const RevertStartDate: Story = {
  name: "Revert Start Date Interaction Test",
  tags: ["regression", "!autodocs"],
  globals: { locale: "en-US" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const date = canvas.getByLabelText(/Start Date/);
    const save = canvas.getByRole("button", { name: "Save Changes" });
    await expect(date).toHaveValue("01/01/2026");
    await userEvent.clear(date);
    await userEvent.type(date, "01/02/2026");
    await expect(save).toBeEnabled();
    await userEvent.clear(date);
    await userEvent.type(date, "01/01/2026");
    await userEvent.tab();
    await expect(date).toHaveValue("01/01/2026");
    await expect(save).toBeDisabled();
  },
};

export const Save: Story = {
  ...General,
  name: "Save Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByLabelText(/Account Book Name/);
    await userEvent.clear(name);
    await userEvent.type(name, "Household Updated");
    await userEvent.click(canvas.getByRole("button", { name: "Save Changes" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      name: "Household Updated",
      referenceCurrency: "CHF",
      startDate: "2026-01-01T00:00:00.000Z",
    });
  },
};

export const GeneralMobile: Story = {
  ...General,
  globals: { viewport: { value: "cashfolioMobile", isRotated: false } },
};
export const GermanMobile: Story = {
  globals: {
    language: "de",
    viewport: { value: "cashfolioMobile", isRotated: false },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole("heading", {
      name: "Kontenbucheinstellungen",
    });
    const pane = title.closest<HTMLElement>(".cf-page-shell")!;
    const remove = canvas.getByRole("button", { name: "Kontenbuch löschen…" });
    remove.scrollIntoView({ block: "nearest" });
    await expect(pane.scrollWidth).toBeLessThanOrEqual(pane.clientWidth);
    await expect(remove.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      window.innerHeight,
    );
  },
};
export const CenteredLayout: Story = {
  name: "Centered Settings Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole("heading", {
      name: "Account Book Settings",
    });
    const pane = title.closest<HTMLElement>(".cf-page-shell")!;
    const invite = canvas.getByRole("button", { name: "Invite a Viewer" });
    const save = canvas.getByRole("button", { name: "Save Changes" });
    const checkLayout = () => {
      const left = title.getBoundingClientRect().left;
      const { right, top } = invite.getBoundingClientRect();
      expect(right - left).toBeCloseTo(744, 0);
      expect(left - pane.getBoundingClientRect().left).toBeCloseTo(
        (pane.clientWidth - 744) / 2,
        0,
      );
      expect(top - save.getBoundingClientRect().bottom).toBeCloseTo(48, 0);
    };
    await waitFor(checkLayout);
    const initialWidth = pane.clientWidth;
    await userEvent.click(
      canvas.getByRole("button", { name: "Collapse Sidebar" }),
    );
    await waitFor(() => {
      expect(pane.clientWidth).toBeGreaterThan(initialWidth);
      checkLayout();
    });
  },
};
export const GeneralDark: Story = {
  ...General,
  parameters: { colorScheme: "dark" },
};
export const Discard: Story = {
  ...General,
  name: "Discard Changes Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByLabelText(/Account Book Name/);
    await userEvent.type(name, " Updated");
    await userEvent.click(
      canvas.getByRole("button", { name: "Discard Changes" }),
    );
    await expect(name).toHaveValue("Household");
    await expect(
      canvas.getByRole("button", { name: "Save Changes" }),
    ).toBeDisabled();
  },
};
export const DraftNavigation: Story = {
  name: "Unsaved Settings Navigation Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const name = canvas.getByLabelText(/Account Book Name/);
    await userEvent.type(name, " draft");
    await userEvent.click(canvas.getByRole("link", { name: "Asset Classes" }));
    const dialog = await body.findByRole("dialog", { name: "Discard Changes" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(name).toHaveValue("Household draft");
    await userEvent.click(
      canvas.getByRole("button", { name: "Discard Changes" }),
    );
  },
};
function testInvitation(refreshFails: boolean): Story["play"] {
  return async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const name = canvas.getByLabelText(/Account Book Name/);
    await userEvent.type(name, " draft");
    await userEvent.click(
      canvas.getByRole("button", { name: "Invite a Viewer" }),
    );
    const dialog = within(
      await body.findByRole("dialog", { name: "Invite a Viewer" }),
    );
    await userEvent.type(
      dialog.getByLabelText(/Email Address/),
      "sam@example.test",
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Create Invitation Link" }),
    );
    if (refreshFails) {
      await expect(await dialog.findByRole("alert")).toHaveTextContent(
        "The change was saved, but the list could not be refreshed.",
      );
    }
    await expect(
      await dialog.findByLabelText("Invitation for sam@example.test"),
    ).toHaveValue(window.location.origin + "/invitation#demo-link");
    await expect(
      dialog.getByRole("button", { name: "Copy Invitation Link" }),
    ).toBeEnabled();
    await expect(args.onInvite).toHaveBeenCalledTimes(1);
    await userEvent.click(dialog.getByRole("button", { name: "Close" }));
    await expect(name).toHaveValue("Household draft");
    await userEvent.click(
      canvas.getByRole("button", { name: "Discard Changes" }),
    );
  };
}

export const Invite: Story = {
  name: "Invite a Viewer Interaction Test",
  tags: ["regression", "!autodocs"],
  play: testInvitation(false),
};

export const InviteRefreshFailure: Story = {
  name: "Invitation Refresh Failure Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    onRefresh: fn(async () => {
      throw new Error("Refresh failed");
    }),
  },
  play: testInvitation(true),
};
