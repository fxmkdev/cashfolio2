import { Box } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { createOrganizerStoryApi, organizeStoryNodes } from "./story-fixtures";
import {
  organizerStoryMeta,
  Harness,
  row,
  select,
  type OrganizerStory as Story,
} from "./story-harness";
const meta = {
  ...organizerStoryMeta,
  title: "Screens/Accounts/Organize/Hierarchy",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: Harness,
};
export default meta;

export const DragIntoGroupView: Story = {
  name: "Drag Into Group Playground",
  tags: ["!regression"],
  play: undefined,
};

export const DragIntoGroup: Story = {
  ...DragIntoGroupView,
  name: "Drag Into Group Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const source = await row(canvasElement, "checking");
    const target = await row(canvasElement, "destination");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    await expect(handle).not.toBeNull();
    const from = handle.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    await userEvent.hover(handle);
    await userEvent.pointer([
      {
        target: handle,
        coords: {
          clientX: from.x + from.width / 2,
          clientY: from.y + from.height / 2,
        },
        keys: "[MouseLeft>]",
      },
      {
        target,
        coords: { clientX: to.x + 180, clientY: to.y + to.height / 2 },
      },
      {
        target,
        coords: { clientX: to.x + 182, clientY: to.y + to.height / 2 },
      },
      {
        target,
        coords: { clientX: to.x + 182, clientY: to.y + to.height / 2 },
        keys: "[/MouseLeft]",
      },
    ]);
    await waitFor(async () =>
      expect(await row(canvasElement, "checking")).toHaveClass(
        "ag-row-level-1",
      ),
    );
  },
};

export const DragAfterEscape: Story = {
  ...DragIntoGroupView,
  name: "Drag After Escape Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const source = await row(canvasElement, "checking");
    const target = await row(canvasElement, "nested");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    const from = handle.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const user = userEvent.setup();
    const dragToCenter = () =>
      user.pointer([
        {
          target: handle,
          coords: { clientX: from.x + 5, clientY: from.y + 5 },
          keys: "[MouseLeft>]",
        },
        {
          target,
          coords: { clientX: to.x + 180, clientY: to.y + to.height / 2 },
        },
      ]);
    await dragToCenter();
    await expect(target).toHaveClass("ag-row-highlight-inside");
    await user.keyboard("{Escape}");
    await user.pointer({ target, keys: "[/MouseLeft]" });
    await expect(target).not.toHaveClass("ag-row-highlight-inside");

    await dragToCenter();
    await expect(target).toHaveClass("ag-row-highlight-inside");
    await row(canvasElement, "holding");
    await user.keyboard("{Escape}");
    await user.pointer({ target, keys: "[/MouseLeft]" });
  },
};

export const DragHoverExpansionView: Story = {
  ...DragIntoGroupView,
  name: "Drag Hover Expansion Playground",
  args: {
    useProvidedApi: true,
    api: createOrganizerStoryApi(undefined, [
      ...organizeStoryNodes,
      ...Array.from({ length: 20 }, (_, i) => ({
        ...organizeStoryNodes[0],
        id: `extra-${i}`,
        name: `Extra ${i}`,
        sortOrder: 10 + i,
      })),
      ...organizeStoryNodes.slice(0, 3).map((node) => ({
        ...node,
        id: `last-${node.id}`,
        name: `Last ${node.name}`,
        parentId: node.parentId && `last-${node.parentId}`,
        sortOrder: 30,
      })),
    ]),
  },
};

export const DragHoverExpansion: Story = {
  ...DragHoverExpansionView,
  name: "Drag Hover Expansion Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const source = await row(canvasElement, "checking");
    const target = await row(canvasElement, "nested");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    const from = handle.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const user = userEvent.setup();
    const point = (offset: number) => ({
      target,
      coords: { clientX: to.x + 180, clientY: to.y + offset },
    });
    const center = point(to.height / 2);
    const pause = (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms));
    const expectClosed = () =>
      expect(
        canvasElement.querySelector('.ag-row[row-id="holding"]'),
      ).toBeNull();

    await user.pointer([
      {
        target: handle,
        coords: { clientX: from.x + 5, clientY: from.y + 5 },
        keys: "[MouseLeft>]",
      },
      point(3),
      center,
    ]);
    await expect(target).toHaveClass("ag-row-highlight-inside");
    await user.pointer(point(to.height - 3));
    await expect(target).toHaveClass("ag-row-highlight-below");
    await pause(900);
    await expectClosed();

    await user.pointer(point(3));
    await expect(target).toHaveClass("ag-row-highlight-above");
    await user.pointer(center);
    await expect(target).toHaveClass("ag-row-highlight-inside");
    const viewport =
      canvasElement.querySelector<HTMLElement>(".ag-grid-viewport")!;
    viewport.scrollTop = to.height * 2;
    await waitFor(() => expect(viewport.scrollTop).toBeGreaterThan(0));
    await pause(900);
    await expectClosed();
    await expect(target).not.toHaveClass("ag-row-highlight-inside");
    viewport.scrollTop = viewport.scrollHeight;
    const last = await row(canvasElement, "last-nested");
    const bottom = last.getBoundingClientRect();
    await user.pointer({
      target: last,
      coords: { clientX: bottom.x + 180, clientY: bottom.bottom - 15 },
    });
    await expect(last).toHaveClass("ag-row-highlight-inside");
    await pause(550);
    await expect(last).toHaveClass("ag-row-group-contracted");
    await row(canvasElement, "last-holding");
    await user.keyboard("{Escape}");
    await user.pointer({ target: last, keys: "[/MouseLeft]" });
  },
};

export const DragReorderAndCancel: Story = {
  ...DragIntoGroupView,
  name: "Drag Reorder And Cancel Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const source = await row(canvasElement, "checking");
    const target = await row(canvasElement, "investments");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    const from = handle.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const user = userEvent.setup();
    await user.pointer([
      {
        target: handle,
        coords: { clientX: from.x + 5, clientY: from.y + 5 },
        keys: "[MouseLeft>]",
      },
      { target, coords: { clientX: to.x + 180, clientY: to.y + 3 } },
      { target, coords: { clientX: to.x + 182, clientY: to.y + 3 } },
    ]);
    await expect(
      within(canvasElement).getByText(/Move 1 item before Investments/),
    ).toBeVisible();
    await user.keyboard("{Escape}");
    await user.pointer({ target, keys: "[/MouseLeft]" });
    await expect(source).toHaveAttribute("row-index", "4");

    await user.pointer([
      {
        target: handle,
        coords: { clientX: from.x + 5, clientY: from.y + 5 },
        keys: "[MouseLeft>]",
      },
      { target, coords: { clientX: to.x + 180, clientY: to.y + 3 } },
      { target, coords: { clientX: to.x + 182, clientY: to.y + 3 } },
      {
        target,
        coords: { clientX: to.x + 182, clientY: to.y + 3 },
        keys: "[/MouseLeft]",
      },
    ]);
    await waitFor(async () =>
      expect(await row(canvasElement, "checking")).toHaveAttribute(
        "row-index",
        "0",
      ),
    );
  },
};

export const DragSelectedSubtreeAndMoveToTopLevel: Story = {
  ...DragIntoGroupView,
  name: "Drag Selected Subtree And Move To Top Level Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    await select(canvasElement, "investments");
    await select(canvasElement, "nested");
    await select(canvasElement, "checking");
    const source = await row(canvasElement, "investments");
    const target = await row(canvasElement, "destination");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    const from = handle.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    await userEvent.pointer([
      {
        target: handle,
        coords: { clientX: from.x + 5, clientY: from.y + 5 },
        keys: "[MouseLeft>]",
      },
      {
        target,
        coords: { clientX: to.x + 180, clientY: to.y + to.height / 2 },
      },
      {
        target,
        coords: { clientX: to.x + 182, clientY: to.y + to.height / 2 },
      },
      {
        target,
        coords: { clientX: to.x + 182, clientY: to.y + to.height / 2 },
        keys: "[/MouseLeft]",
      },
    ]);
    await waitFor(async () =>
      expect(await row(canvasElement, "investments")).toHaveClass(
        "ag-row-level-1",
      ),
    );
    await expect(await row(canvasElement, "checking")).toHaveClass(
      "ag-row-level-1",
    );
    await expect(await row(canvasElement, "nested")).toHaveClass(
      "ag-row-level-2",
    );
    const canvas = within(canvasElement);
    await userEvent.click(
      within(
        canvas.getByRole("toolbar", { name: "Organize Account Actions" }),
      ).getByRole("button", {
        name: "Move To…",
      }),
    );
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", {
        name: "Move To…",
      }),
    );
    await expect(dialog.getByLabelText("Destination")).toHaveValue("Top Level");
    await userEvent.click(dialog.getByRole("button", { name: "Move" }));
    await waitFor(async () =>
      expect(await row(canvasElement, "investments")).toHaveClass(
        "ag-row-level-0",
      ),
    );
    await expect(await row(canvasElement, "checking")).toHaveClass(
      "ag-row-level-0",
    );
    await expect(await row(canvasElement, "nested")).toHaveClass(
      "ag-row-level-1",
    );
  },
};

export const NarrowDragFeedbackKeepsRowsStationaryView: Story = {
  args: { api: createOrganizerStoryApi() },
  render: (args) => (
    <Box w={650}>
      <Harness {...args} useProvidedApi />
    </Box>
  ),
  name: "Narrow Drag Feedback Keeps Rows Stationary Playground",
  tags: ["!regression"],
  play: undefined,
};

export const NarrowDragFeedbackKeepsRowsStationary: Story = {
  ...NarrowDragFeedbackKeepsRowsStationaryView,
  name: "Narrow Drag Feedback Keeps Rows Stationary Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await select(canvasElement, "checking");
    await select(canvasElement, "empty");
    const source = await row(canvasElement, "checking");
    const target = await row(canvasElement, "cash");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    const top = canvas.getByRole("treegrid").getBoundingClientRect().top;
    const bounds = handle.getBoundingClientRect();
    const destination = target.getBoundingClientRect();
    const original = args.api.move;
    const move = fn(original);
    args.api.move = move;
    const user = userEvent.setup();
    try {
      await user.pointer([
        {
          target: handle,
          coords: { clientX: bounds.x + 5, clientY: bounds.y + 5 },
          keys: "[MouseLeft>]",
        },
        {
          target,
          coords: {
            clientX: destination.x + 180,
            clientY: destination.y + destination.height / 2,
          },
        },
        {
          target,
          coords: {
            clientX: destination.x + 182,
            clientY: destination.y + destination.height / 2,
          },
        },
      ]);
      await expect(canvas.getByText(/Move 2 items into Cash/)).toBeVisible();
      await expect(
        canvas.getByRole("treegrid").getBoundingClientRect().top,
      ).toBeCloseTo(top, 0);
      await user.keyboard("{Escape}");
      await user.pointer({ target, keys: "[/MouseLeft]" });
      await expect(move).not.toHaveBeenCalled();
    } finally {
      args.api.move = original;
    }
  },
};
