import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { UserSettingsPageView } from "./-page-view";

const meta = {
  title: "Screens/User/Settings",
  component: UserSettingsPageView,
  parameters: {
    controls: { disable: true },
    docs: {
      description: {
        component:
          "This profile uses English (Switzerland) for Regional Format. The German story pins the display language to Deutsch.",
      },
    },
  },
  args: {
    returnTarget: null,
    settings: {
      profileAvailable: true,
      name: "Ada Lovelace",
      avatarUrl: "",
      initials: "AL",
      locale: "en-CH",
      language: null,
      enabledLanguages: ["en", "de"],
    },
    onSubmit: fn(async () => {}),
  },
} satisfies Meta<typeof UserSettingsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const German: Story = {
  globals: { language: "de" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Benutzereinstellungen" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("combobox", { name: /Regionales Format/ }),
    ).toHaveValue("Englisch (Schweiz)");
  },
};
