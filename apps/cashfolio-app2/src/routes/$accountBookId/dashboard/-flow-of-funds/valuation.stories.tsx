import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { baseOverview } from "../-page-view.story-fixtures";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { mixedValuations } from "./fixtures";
import { clickFlow, chooseFlow } from "./flow.story-support";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Flow of Funds",
};
export default meta;
type Story = StoryObj<typeof meta>;

function overview(gain: number, loss: number, transactions = true) {
  return {
    ...baseOverview,
    flowOfFunds: {
      ...baseOverview.flowOfFunds,
      all: mixedValuations(gain, loss, transactions),
    },
  };
}

export const NetGain: Story = {
  args: { overview: overview(1200, 900) },
  decorators: [
    (Story) => (
      <div style={{ minWidth: 1180 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement, args }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    const card = within(element);
    await chooseFlow(canvasElement, /Expand Income/);
    await chooseFlow(canvasElement, /Expand Housing/);
    await chooseFlow(canvasElement, /Open Net Gain Sources/, true);
    await expect(
      await card.findByText(/Gains enter from the left/),
    ).toBeVisible();
    await chooseFlow(canvasElement, /Expand Investments Gains/);
    await chooseFlow(canvasElement, /Open Stocks Gains/);
    await expect(args.onGainLossUnitAccountDoubleClick).toHaveBeenCalledWith(
      "stocks",
    );
    await userEvent.click(card.getByRole("button", { name: "Up" }));
    await expect(
      await card.findByText(/Expanded Income and Housing/),
    ).toBeVisible();
  },
};

export const NetLoss: Story = {
  parameters: { colorScheme: "dark" },
  args: { overview: overview(900, 1200, false) },
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    const card = within(element);
    await clickFlow(element, "Net Loss", 0.8, 0, 2);
    await expect(
      await card.findByText(/Gains enter from the left/),
    ).toBeVisible();
    await userEvent.click(card.getByRole("button", { name: "Up" }));
    await clickFlow(element, "Net Loss", 0.8);
    await expect(
      await card.findByText(/Gains enter from the left/),
    ).toBeVisible();
    await chooseFlow(canvasElement, /Expand Investments Losses/, true);
    await expect(await card.findByText(/Showing Investments/)).toBeVisible();
    await userEvent.click(card.getByRole("button", { name: "Gains/Losses" }));
    await expect(
      await card.findByText(/Gains enter from the left/),
    ).toBeVisible();
  },
};

export const OffsettingValuations: Story = {
  args: { overview: overview(1200, 1200, false) },
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await expect(
      card.getByText(/Gains and losses offset each other/),
    ).toBeVisible();
    await userEvent.click(
      card.getByRole("button", { name: "View Gains/Losses" }),
    );
    await expect(
      await card.findByText(/Gains enter from the left/),
    ).toBeVisible();
    await userEvent.click(card.getByRole("button", { name: "All Funds" }));
    await userEvent.click(card.getByText("Exclude"));
    await expect(card.getByText("No flows for this period.")).toBeVisible();
    await expect(card.queryByText("View Gains/Losses")).toBeNull();
    await userEvent.click(card.getByText("Net"));
    await userEvent.click(
      card.getByRole("button", { name: "View Gains/Losses" }),
    );
  },
};

export const Gross: Story = {
  args: { overview: overview(1200, 900) },
  decorators: [
    (Story) => (
      <div style={{ minWidth: 1180 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const card = within(
      await within(canvasElement).findByTestId("flow-of-funds"),
    );
    await chooseFlow(canvasElement, /Open Net Gain/);
    await userEvent.click(card.getByText("Gross"));
    await expect(card.queryByRole("button", { name: "Up" })).toBeNull();
    await chooseFlow(canvasElement, /Expand Gains Sources/);
    await chooseFlow(canvasElement, /Expand Losses Uses/);
    await expect(
      await card.findByText(/Expanded Gains and Losses/),
    ).toBeVisible();
  },
};
