import { displayLanguages } from "@/shared/users/display-language";
import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, within } from "storybook/test";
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
      enabledLanguages: displayLanguages,
    },
    onSubmit: fn<ComponentProps<typeof UserSettingsPageView>["onSubmit"]>(
      async () => {},
    ),
  },
} satisfies Meta<typeof UserSettingsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const LanguageOnly: Story = {
  args: {
    settings: {
      ...meta.args.settings,
      // Existing provider data may predate the current validation rules.
      name: "A".repeat(129),
    },
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox", { name: "Language" }));
    await userEvent.click(
      await screen.findByRole("option", { name: "Deutsch" }),
    );
    const save = canvas.getByRole("button", { name: "Save" });
    args.onSubmit.mockRejectedValueOnce(new Error("private diagnostics"));
    await userEvent.click(save);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Could not save user settings.",
    );
    await expect(
      canvas.getByRole("combobox", { name: "Language" }),
    ).toHaveValue("Deutsch");
    await userEvent.click(save);
    await expect(args.onSubmit).toHaveBeenCalledTimes(2);
    await expect(args.onSubmit).toHaveBeenLastCalledWith({ language: "de" });
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const Spanish: Story = {
  globals: { language: "es" },
  args: {
    settings: { ...meta.args.settings, language: "es", locale: "es-MX" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Configuración de usuario" }),
    ).toBeVisible();
    await expect(canvas.getByRole("combobox", { name: "Idioma" })).toHaveValue(
      "Español (Latinoamérica)",
    );
    await expect(
      canvas.getByRole("combobox", { name: /Formato regional/ }),
    ).toHaveValue("español (México)");
  },
};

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
