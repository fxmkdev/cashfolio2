import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { controllerStoryMeta } from "./story-meta";

const meta = { ...controllerStoryMeta, title: "Screens/Securities" };
export default meta;
type Story = StoryObj<typeof meta>;

const selected = { q: "ALP", selectedSymbol: "ALP", selectedMic: "XNAS" };

export const ExpiredReference: Story = {
  args: { scenario: "expiredReference", initialView: selected },
  name: "Expired Listing Refresh Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "invalid or expired",
    );
    await expect(
      canvas.queryByRole("button", { name: "Retry Price History" }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Copy Symbol" }),
    ).toBeEnabled();
    await userEvent.click(
      canvas.getByRole("button", { name: "Refresh Results" }),
    );
    await expect(
      await canvas.findByLabelText("Latest Closing Price"),
    ).toHaveTextContent("USD");
    await expect(
      canvas.getByLabelText("Fixture Search Requests"),
    ).toHaveTextContent("2");
    await expect(
      canvas.getByLabelText("Fixture History Requests"),
    ).toHaveTextContent("2");
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
  },
};

export const NoExchangeIdentifier: Story = {
  args: {
    scenario: "missingMic",
    initialView: { q: "OLD", selectedSymbol: "OLD" },
  },
  globals: { language: "de" },
  name: "Missing Exchange Identifier Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Börsenkennung (MIC)",
    );
    await expect(
      canvas.queryByRole("button", { name: "Kursverlauf erneut laden" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "Symbol kopieren" }),
    );
    await expect(await canvas.findByText("Symbol kopiert.")).toBeVisible();
    await expect(
      canvas.getByLabelText("Fixture History Requests"),
    ).toHaveTextContent("0");
  },
};

export const MissingConfiguration: Story = {
  args: { scenario: "missingConfiguration", initialView: { q: "ALP" } },
  name: "Missing Marketstack Configuration Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Marketstack is not configured. Contact an administrator.",
    );
    await expect(
      canvas.queryByRole("button", { name: "Retry Results" }),
    ).not.toBeInTheDocument();
  },
};

export const QuotaOnRestore: Story = {
  args: { scenario: "searchQuota", initialView: selected },
  globals: { language: "de" },
  name: "Search Quota During Restore Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getAllByText(/Anfragelimit von Marketstack/)).toHaveLength(
        2,
      ),
    );
    await expect(
      canvas.queryByRole("button", {
        name: /Ergebnisse erneut laden|Auswahl erneut laden/,
      }),
    ).not.toBeInTheDocument();
    await expect(
      canvas.getByLabelText("Fixture Resolve Requests"),
    ).toHaveTextContent("0");
    await expect(
      canvas.getByLabelText("Fixture Search Requests"),
    ).toHaveTextContent("1");
  },
};

function historyFailure(
  scenario: "historyQuota" | "historySubscription",
  expected: string,
): Story {
  return {
    args: { scenario, initialView: selected },
    tags: ["regression", "!autodocs"],
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await expect(await canvas.findByRole("alert")).toHaveTextContent(
        expected,
      );
      await expect(
        canvas.queryByRole("button", { name: "Retry Price History" }),
      ).not.toBeInTheDocument();
      await expect(
        canvas.getByRole("button", { name: "Copy Symbol" }),
      ).toBeEnabled();
    },
  };
}
export const HistoryQuota: Story = {
  ...historyFailure(
    "historyQuota",
    "request limit has been reached. Please try again later.",
  ),
  name: "History Quota Interaction Test",
};
export const HistorySubscription: Story = {
  ...historyFailure(
    "historySubscription",
    "subscription does not include this data. Contact an administrator.",
  ),
  name: "History Subscription Interaction Test",
};
