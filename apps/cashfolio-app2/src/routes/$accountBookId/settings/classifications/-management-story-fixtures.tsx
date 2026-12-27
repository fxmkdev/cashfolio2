import {
  assetClassStoryNodes,
  createAssetClassStoryApi,
} from "@/components/hierarchy-organize/asset-class-story-fixtures";
import { Stack } from "@mantine/core";
import type { Meta } from "@storybook/react-vite";
import { useState, type ComponentProps } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { ClassificationsPageView } from "./-page-view";

export async function gridRow(canvasElement: HTMLElement, id: string) {
  const selector = `.ag-grid-scrolling-container > .ag-row[row-id="${id}"]:not(.ag-opacity-zero)`;
  await waitFor(() =>
    expect(canvasElement.querySelector(selector)).not.toBeNull(),
  );
  return canvasElement.querySelector<HTMLElement>(selector)!;
}
export async function rowActions(canvasElement: HTMLElement, id: string) {
  const row = await gridRow(canvasElement, id);
  await userEvent.hover(row);
  return (label: string) =>
    within(row).getByRole("button", { name: new RegExp(`^${label} `) });
}

function ManagementHarness(
  props: ComponentProps<typeof ClassificationsPageView>,
) {
  const [api] = useState(() =>
    createAssetClassStoryApi(
      props.nodes.map((node) => ({ ...node, nodeType: "assetClass" as const })),
    ),
  );
  const [organizerApi] = useState(() => ({
    ...api,
    delete: async (
      target: Parameters<typeof api.delete>[0],
      replacementId?: string | null,
    ) => {
      await props.onDelete(target.id, replacementId ?? null);
      await api.delete(target, replacementId);
    },
  }));
  return (
    <ClassificationsPageView
      {...props}
      organizerApi={organizerApi}
      onAddDefaults={async (ids, version) => {
        await props.onAddDefaults(ids, version);
        await api.addDefaults(ids, version);
      }}
      onSave={async (draft) => {
        await props.onSave(draft);
        await api.save(draft);
      }}
    />
  );
}

export const managementMeta = {
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: ClassificationsPageView,
  decorators: [
    (Story) => (
      <Stack h={600} mih={0}>
        <Story />
      </Stack>
    ),
  ],
  render: (args) => <ManagementHarness {...args} />,
  args: {
    nodes: assetClassStoryNodes,
    onAddDefaults: fn(async (_ids: string[], _version: string) => {}),
    onSave: fn(async () => {}),
    onDelete: fn(async () => {}),
    onRefresh: fn(async () => {}),
  },
} satisfies Meta<typeof ClassificationsPageView>;
