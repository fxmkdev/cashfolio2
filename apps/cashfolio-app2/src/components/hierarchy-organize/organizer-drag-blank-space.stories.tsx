import { expect, fn, userEvent } from "storybook/test";
import { createOrganizerStoryApi, organizeStoryNodes } from "./story-fixtures";
import {
  Harness,
  organizerStoryMeta,
  row,
  type OrganizerStory as Story,
} from "./story-harness";

export default {
  ...organizerStoryMeta,
  title: "Screens/Accounts/Organize/Hierarchy",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: Harness,
};

export const DragBelowLastGroupView: Story = {
  name: "Drag Below Last Group Playground",
  tags: ["!regression"],
  args: {
    useProvidedApi: true,
    api: createOrganizerStoryApi(
      undefined,
      organizeStoryNodes
        .filter(({ id }) =>
          ["checking", "investments", "nested", "holding"].includes(id),
        )
        .map((node) =>
          node.id === "checking" ? { ...node, sortOrder: -1 } : node,
        ),
    ),
  },
};

export const DragBelowLastGroup: Story = {
  ...DragBelowLastGroupView,
  name: "Drag Below Last Group Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const source = await row(canvasElement, "checking");
    const group = await row(canvasElement, "nested");
    const handle = source.querySelector<HTMLElement>(".ag-row-drag")!;
    const viewport =
      canvasElement.querySelector<HTMLElement>(".ag-grid-viewport")!;
    const from = handle.getBoundingClientRect();
    const to = group.getBoundingClientRect();
    const blank = {
      target: viewport,
      coords: {
        clientX: to.x + 180,
        clientY: viewport.getBoundingClientRect().bottom - 10,
      },
    };
    await expect(blank.coords.clientY).toBeGreaterThan(to.bottom);
    const user = userEvent.setup();
    const original = args.api.move;
    const move = fn(original);
    args.api.move = move;
    try {
      await user.pointer([
        {
          target: handle,
          coords: { clientX: from.x + 5, clientY: from.y + 5 },
          keys: "[MouseLeft>]",
        },
        {
          target: group,
          coords: { clientX: to.x + 180, clientY: to.y + to.height / 2 },
        },
      ]);
      await expect(group).toHaveClass("ag-row-highlight-inside");
      await user.pointer(blank);
      await expect(group).not.toHaveClass("ag-row-highlight-inside");
      await new Promise((resolve) => setTimeout(resolve, 900));
      await expect(group).toHaveClass("ag-row-group-contracted");
      await user.pointer({ ...blank, keys: "[/MouseLeft]" });
      await expect(move).not.toHaveBeenCalled();
    } finally {
      args.api.move = original;
    }
  },
};
