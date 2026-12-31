import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack, Title } from "@mantine/core";
import { expect, fn, userEvent, within } from "storybook/test";
import { SettingsPageView } from "./-page-view";
import { Members } from "./-members";
import { SettingsActions } from "./-settings-actions";

const meta = {
  title: "Screens/Settings/Overview",
  component: SettingsPageView,
  parameters: {
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: "/storybook-book/settings" },
  },
  args: {
    accountBookId: "storybook-book",
    settings: {
      id: "storybook-book",
      name: "Household",
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01T00:00:00.000Z"),
      unitUsage: { currencies: ["CHF"], cryptocurrencies: [] },
    },
    onSubmit: fn(async () => undefined),
  },
  render: (args) => (
    <Box p="md" maw={776}>
      <Stack gap="xl">
        <Title order={2}>Account Book Settings</Title>
        <Title order={3}>General</Title>
        <SettingsPageView {...args} />
        <Members
          onInvite={fn(async () => "demo-link")}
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
          onRefresh={fn()}
        />
        <SettingsActions
          accountBookName={args.settings.name}
          viewerCount={1}
          onDelete={fn(async () => undefined)}
        />
      </Stack>
    </Box>
  ),
} satisfies Meta<typeof SettingsPageView>;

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
export const Invite: Story = {
  ...General,
  name: "Invite a Viewer Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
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
    await expect(
      await dialog.findByLabelText("Invitation for sam@example.test"),
    ).toHaveValue(window.location.origin + "/invitation#demo-link");
    await userEvent.click(dialog.getByRole("button", { name: "Close" }));
    await expect(name).toHaveValue("Household draft");
    await userEvent.click(
      canvas.getByRole("button", { name: "Discard Changes" }),
    );
  },
};
