import type { StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { baseOverview } from "../-page-view.story-fixtures";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import { exampleFunds, smallBranchFunds } from "./fixtures";
import { chooseFlow, clickFlow, hoverFlow } from "./flow.story-support";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Flow of Funds",
};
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
    await userEvent.click(
      within(element).getByRole("button", { name: "Explore Flows" }),
    );
    const art = await body.findByRole("menuitem", { name: /Open Art Classes/ });
    await expect(art).toHaveTextContent("6.25");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(art).not.toBeInTheDocument());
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

export const FocusSmallBranch: Story = {
  ...SmallBranch,
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    const card = within(element);
    element.scrollIntoView({ block: "center" });
    const reset = async () => {
      // In focus, the single parent is centered with a 12px gap above it.
      const target = element.querySelector<HTMLElement>(
        ".ag-charts-series-area",
      )!;
      const box = target.getBoundingClientRect();
      await userEvent.pointer({
        target,
        coords: { clientX: box.left + 7, clientY: box.top + 1 },
        keys: "[MouseLeft][MouseLeft]",
      });
      await waitFor(() =>
        expect(card.queryByRole("button", { name: "Up" })).toBeNull(),
      );
    };
    await clickFlow(element, "Hobbies Uses", "lastNode", 0, 2);
    await expect(await card.findByText(/Hobbies · .*20/)).toBeVisible();
    await reset();
    await expect(
      card.getByRole("button", { name: "Collapse All" }),
    ).toBeDisabled();

    await clickFlow(element, "Hobbies Uses", "lastNode");
    await expect(await card.findByText(/Expanded Hobbies/)).toBeVisible();
    await clickFlow(element, "→ Hobbies", 0.5, 0, 2);
    await expect(await card.findByText(/Showing Hobbies/)).toBeVisible();
    await reset();
    await expect(await card.findByText(/Expanded Hobbies/)).toBeVisible();
    await clickFlow(element, "→ Hobbies", 0.5);
    await waitFor(() =>
      expect(card.getByRole("button", { name: "Collapse All" })).toBeDisabled(),
    );
  },
};

export const HeldSecondPress: Story = {
  ...SmallBranch,
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    const point = await hoverFlow(element, "→ Hobbies", 0.75);
    // Press again before 510 ms, then release after the original deadline.
    // Expanding at the deadline would put Books under the pointer.
    await userEvent.pointer(
      ["[MouseLeft]", "[MouseLeft>]", "[/MouseLeft]"].map((keys) => ({
        ...point,
        keys,
      })),
      { delay: 320 },
    );
    await expect(
      within(canvasElement.ownerDocument.body).queryByRole("dialog"),
    ).toBeNull();
    await expect(
      await within(element).findByText(/Showing Hobbies/),
    ).toBeVisible();
  },
};

export const QuickLeaf: Story = {
  ...SmallBranch,
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    await clickFlow(element, "Hobbies Uses", "lastNode");
    await clickFlow(element, "Housing Uses", "lastNode", -80);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole(
      "dialog",
    );
    await expect(dialog).toHaveTextContent("Housing");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(
      await within(element).findByText(/Expanded Hobbies/),
    ).toBeVisible();
  },
};

const paired = smallBranchFunds();
const salary = paired.sources.accountStructure[0]!;
paired.sources.accountStructure[0] = {
  ...salary,
  id: "income",
  label: "Income",
  target: undefined,
  children: [salary],
};

export const QuickExpansions: Story = {
  ...SmallBranch,
  args: {
    overview: {
      ...baseOverview,
      flowOfFunds: { ...baseOverview.flowOfFunds, all: paired },
    },
  },
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    element.scrollIntoView({ block: "center" });
    await clickFlow(element, "Income Sources", "firstNode");
    await clickFlow(element, "Hobbies Uses", "lastNode");
    await expect(
      await within(element).findByText(/Expanded Income and Hobbies/),
    ).toBeVisible();
  },
};

const narrowFunds = exampleFunds(false);
const housing = narrowFunds.sources.accountStructure.find(
  (n) => n.id === "housing",
)!;
housing.label = "Housing and Maintenance for the Entire Household";

export const Narrow: Story = {
  args: {
    overview: {
      ...baseOverview,
      flowOfFunds: { ...baseOverview.flowOfFunds, all: narrowFunds },
    },
  },
  decorators: [
    (Story) => (
      <div style={{ width: 390 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const element = await within(canvasElement).findByTestId("flow-of-funds");
    const card = within(element);
    await chooseFlow(canvasElement, /Expand Housing/);
    await expect(await card.findByText(/Household · .*1,?900/)).toBeVisible();
    await expect(element.scrollWidth).toBeLessThanOrEqual(
      element.clientWidth + 1,
    );
    await chooseFlow(canvasElement, /Expand Utilities/);
    await expect(await card.findByText(/Utilities · .*300/)).toBeVisible();
    await expect(element.scrollWidth).toBeLessThanOrEqual(
      element.clientWidth + 1,
    );
    await userEvent.click(card.getByRole("button", { name: "Up" }));
    await expect(await card.findByText(/Showing Housing/)).toBeVisible();
  },
};
