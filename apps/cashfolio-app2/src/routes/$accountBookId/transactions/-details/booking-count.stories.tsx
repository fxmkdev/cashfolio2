import type { Meta, StoryObj } from "@storybook/react-vite";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import { expect, fn, waitFor } from "storybook/test";
import { isDisplayLanguage } from "@/shared/users/display-language";
import { createAppI18n } from "@/i18n";
import { BookingCount } from "./booking-messages";

const meta = {
  title: "Screens/Transactions/Booking Count",
  component: BookingCount,
  parameters: { controls: { disable: true } },
  args: { count: 2 },
} satisfies Meta<typeof BookingCount>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Single: Story = { args: { count: 1 } };

const checkHydration: Story["play"] = async ({
  args,
  canvasElement,
  globals,
}) => {
  const language = isDisplayLanguage(globals.language)
    ? globals.language
    : "en";
  const expected = { en: "2 bookings", de: "2 Buchungen", es: "2 apuntes" }[
    language
  ];
  await expect(canvasElement).toHaveTextContent(expected);

  const mounted = fn();
  const onRecoverableError = fn();
  const view = () => (
    <I18nextProvider i18n={createAppI18n(language)}>
      <span ref={mounted}>
        <BookingCount count={args.count} />
      </span>
    </I18nextProvider>
  );
  const container = document.createElement("div");
  container.innerHTML = renderToString(view());
  const original = container.firstChild;
  const root = hydrateRoot(container, view(), { onRecoverableError });
  try {
    await waitFor(() => expect(mounted).toHaveBeenCalled());
    await expect(onRecoverableError).not.toHaveBeenCalled();
    await expect(container.firstChild).toBe(original);
    await expect(container.textContent).toBe(expected);
  } finally {
    root.unmount();
  }
};

export const EnglishHydration: Story = {
  ...Default,
  name: "English Hydration Interaction Test",
  globals: { language: "en" },
  tags: ["regression", "!autodocs"],
  play: checkHydration,
};

export const SpanishHydration: Story = {
  ...Default,
  name: "Spanish Hydration Interaction Test",
  globals: { language: "es" },
  tags: ["regression", "!autodocs"],
  play: checkHydration,
};

export const GermanHydration: Story = {
  ...Default,
  name: "German Hydration Interaction Test",
  globals: { language: "de" },
  tags: ["regression", "!autodocs"],
  play: checkHydration,
};
