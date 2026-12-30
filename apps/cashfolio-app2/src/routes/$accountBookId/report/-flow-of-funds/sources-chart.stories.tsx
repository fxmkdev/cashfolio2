import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { baseOverview } from "../-page-view.story-fixtures";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { smallBranchFunds } from "./fixtures";
import { chooseFlow, clickFlow } from "./flow.story-support";

const meta = { ...reportPageStoryMeta, title: "Screens/Report/Flow of Funds" };
export default meta;
type Story = StoryObj<typeof meta>;

export const SmallBranch: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: 1100 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    onFundTransaction: fn(),
    loadFundTransactions: fn(async () => ({ total: 0, rows: [] })),
    overview: {
      ...baseOverview,
      flowOfFunds: { ...baseOverview.flowOfFunds, all: smallBranchFunds() },
    },
  },
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    await chooseFlow(canvasElement, /Expand Hobbies/);
    await expect(
      await within(canvasElement).findByText(/Expanded Hobbies/),
    ).toBeVisible();
    const body = within(canvasElement.ownerDocument.body);
    // At the midpoint of the last stage the ribbons are ~12 px apart.
    // Both are in range here. The tooltip and click must pick the nearer one.
    for (const [label, x, offset] of [
      ["Art Classes", 5 / 6, -2],
      ["Books", 5 / 6, 2],
      ["Books", "lastNode", 18],
    ] as const) {
      const tooltip = x === "lastNode" ? label + " Uses" : "Hobbies → " + label;
      await clickFlow(element, tooltip, x, offset);
      const dialog = await body.findByRole("dialog");
      await expect(dialog).toHaveTextContent(label);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
    }
  },
};
