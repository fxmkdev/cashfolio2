import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { createOrganizerStoryApi } from "@/components/hierarchy-organize/story-fixtures";
import { AccountsPageView } from "../view";
import { AccountsPageStoryHarness } from "./harness";
import { openRowActionsMenu } from "@/components/grid/row-actions-menu.story-helpers";
import { organizeAccountNodes } from "./organize-action-fixtures";

const meta: Meta<typeof AccountsPageView> = {
  title: "Screens/Accounts/Organize/Move",
  component: AccountsPageView,
  parameters: {
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: "/storybook-book/accounts?tab=BALANCE&mode=active" },
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

function rowMoveStory(archived: boolean, assetClass: boolean): Story {
  return {
    args: {
      organizerApi: createOrganizerStoryApi(
        undefined,
        organizeAccountNodes(archived),
      ),
    },
    render: (args) => (
      <AccountsPageStoryHarness
        initialMode={archived ? "archived" : "active"}
        organizerApi={args.organizerApi}
        initialGrouping={assetClass ? "assetClass" : "accountStructure"}
        expandGroups
        bulkAssignment
        routeSmoke
      />
    ),
    play: async ({ canvasElement, args }) => {
      const canvas = within(canvasElement),
        body = within(canvasElement.ownerDocument.body);
      const move = fn(args.organizerApi!.move);
      args.organizerApi!.move = move;
      const row = (
        await canvas.findByText("Checking", { exact: true })
      ).closest<HTMLElement>(".ag-row")!;
      const menu = await openRowActionsMenu(row);
      await userEvent.click(menu.getByRole("menuitem", { name: "Move To…" }));
      const dialog = within(
        await body.findByRole("dialog", { name: "Move To…" }),
      );
      await expect(
        canvas.queryByRole("region", { name: "Organize Accounts" }),
      ).not.toBeInTheDocument();
      await expect(canvas.getByTestId("router-search")).not.toHaveTextContent(
        '"organize":true',
      );
      // Moving an archived target includes archived groups in the destination tree.
      const destination = dialog.getByLabelText("Destination");
      await userEvent.click(destination);
      await userEvent.clear(destination);
      await userEvent.type(destination, "Cash");
      await expect(body.getByRole("option", { name: /Cash/ })).toBeVisible();
      await userEvent.clear(destination);
      await userEvent.type(destination, "Top Level");
      await userEvent.click(body.getByRole("option", { name: "Top Level" }));
      await userEvent.click(dialog.getByRole("button", { name: "Move" }));
      await waitFor(() =>
        expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      await expect(move).toHaveBeenCalledOnce();
      await expect(move.mock.calls[0][0].items).toEqual([
        expect.objectContaining({ id: "account-checking" }),
      ]);
      await expect(canvas.getByTestId("router-search")).not.toHaveTextContent(
        '"organize":true',
      );
      await expect(
        canvas.queryByRole("button", { name: "Move To…" }),
      ).not.toBeInTheDocument();
    },
  };
}
const DefaultAccountMoveConfiguration = rowMoveStory(false, false);
export const DefaultAccountMoveView: Story = {
  ...DefaultAccountMoveConfiguration,
  name: "Account Move Playground",
  tags: ["!regression"],
  play: undefined,
};
export const DefaultAccountMove: Story = {
  ...DefaultAccountMoveView,
  name: "Account Move Interaction Test",
  tags: ["regression", "!autodocs"],
  play: DefaultAccountMoveConfiguration.play,
};
export const TranslatedRowMove: Story = {
  ...DefaultAccountMoveView,
  name: "Translated Row Move Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    organizerApi: createOrganizerStoryApi(
      undefined,
      organizeAccountNodes().map((node) => ({
        ...node,
        nameTranslations: { en: `Translated ${node.name}` },
      })),
    ),
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const row = (
      await within(canvasElement).findByText("Checking", { exact: true })
    ).closest<HTMLElement>(".ag-row")!;
    const menu = await openRowActionsMenu(row);
    await userEvent.click(menu.getByRole("menuitem", { name: "Move To…" }));
    const dialog = within(
      await body.findByRole("dialog", { name: "Move To…" }),
    );
    const destination = await dialog.findByLabelText("Destination");
    await userEvent.click(destination);
    await userEvent.clear(destination);
    await userEvent.type(destination, "Translated Assets / Translated Cash");
    await expect(
      await body.findByRole("option", { name: /Translated Cash/ }),
    ).toBeVisible();
    await userEvent.clear(destination);
    await userEvent.click(
      await body.findByRole("option", { name: /Translated Assets/ }),
    );
    await userEvent.click(dialog.getByRole("radio", { name: "Before" }));
    await userEvent.click(dialog.getByLabelText("Sibling"));
    await expect(
      await body.findByRole("option", { name: "Translated Wallet" }),
    ).toBeVisible();
  },
};

const DefaultAssetClassAccountMoveConfiguration = rowMoveStory(false, true);
export const DefaultAssetClassAccountMoveView: Story = {
  ...DefaultAssetClassAccountMoveConfiguration,
  name: "Asset Class Account Move Playground",
  tags: ["!regression"],
  play: undefined,
};
export const DefaultAssetClassAccountMove: Story = {
  ...DefaultAssetClassAccountMoveView,
  name: "Asset Class Account Move Interaction Test",
  tags: ["regression", "!autodocs"],
  play: DefaultAssetClassAccountMoveConfiguration.play,
};
const DefaultArchivedAccountMoveConfiguration = rowMoveStory(true, false);
export const DefaultArchivedAccountMoveView: Story = {
  ...DefaultArchivedAccountMoveConfiguration,
  name: "Archived Account Move Playground",
  tags: ["!regression"],
  play: undefined,
};
export const DefaultArchivedAccountMove: Story = {
  ...DefaultArchivedAccountMoveView,
  name: "Archived Account Move Interaction Test",
  tags: ["regression", "!autodocs"],
  play: DefaultArchivedAccountMoveConfiguration.play,
};

export const Default: Story = {
  args: {
    organizerApi: createOrganizerStoryApi(undefined, organizeAccountNodes()),
  },
  render: (args) => (
    <AccountsPageStoryHarness
      initialMode="active"
      organizerApi={args.organizerApi}
      expandGroups
    />
  ),
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

export const DefaultMoveLoadingAndRetry: Story = {
  ...Default,
  name: "Default Move Loading And Retry Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    const api = args.organizerApi!;
    const original = api.load;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.load = fn(original).mockImplementationOnce(async () => {
      await gate;
      throw new Error("Offline");
    });
    try {
      const row = (
        await canvas.findByText("Checking", { exact: true })
      ).closest<HTMLElement>(".ag-row")!;
      const menu = await openRowActionsMenu(row);
      await userEvent.click(menu.getByRole("menuitem", { name: "Move To…" }));
      const modal = await body.findByRole("dialog", { name: "Move To…" });
      const dialog = within(modal);
      await expect(
        dialog.getByRole("button", { name: "Cancel" }),
      ).toBeEnabled();
      await expect(
        dialog.queryByLabelText("Destination"),
      ).not.toBeInTheDocument();
      release();
      await expect(await dialog.findByRole("alert")).toHaveTextContent(
        "Could not load",
      );
      await userEvent.click(dialog.getByRole("button", { name: "Try Again" }));
      await expect(await dialog.findByLabelText("Destination")).toBeEnabled();
      await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(modal).not.toBeInTheDocument());
    } finally {
      release();
      api.load = original;
    }
  },
};

export const DefaultMoveCancelsPendingLoad: Story = {
  args: {
    organizerApi: createOrganizerStoryApi(undefined, organizeAccountNodes()),
  },
  render: (args) => (
    <AccountsPageStoryHarness
      initialMode="active"
      organizerApi={args.organizerApi}
      expandGroups
    />
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    const api = args.organizerApi!,
      original = api.load;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const load = fn(original).mockImplementationOnce(async () => {
      await gate;
      return original();
    });
    api.load = load;
    try {
      const row = (
        await canvas.findByText("Checking", { exact: true })
      ).closest<HTMLElement>(".ag-row")!;
      const menu = await openRowActionsMenu(row);
      await userEvent.click(menu.getByRole("menuitem", { name: "Move To…" }));
      const dialog = within(
        await body.findByRole("dialog", { name: "Move To…" }),
      );
      await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
      await waitFor(() =>
        expect(body.queryByRole("dialog")).not.toBeInTheDocument(),
      );
      release();
      await load.mock.results[0].value;
      await expect(body.queryByRole("dialog")).not.toBeInTheDocument();
      const reopenedMenu = await openRowActionsMenu(row);
      await userEvent.click(
        reopenedMenu.getByRole("menuitem", { name: "Move To…" }),
      );
      const reopened = within(
        await body.findByRole("dialog", { name: "Move To…" }),
      );
      await expect(await reopened.findByLabelText("Destination")).toBeEnabled();
      await expect(load).toHaveBeenCalledTimes(2);
      await userEvent.click(reopened.getByRole("button", { name: "Cancel" }));
    } finally {
      release();
      api.load = original;
    }
  },
  name: "Default Move Cancels Pending Load Interaction Test",
  tags: ["regression", "!autodocs"],
};

const refreshMoveMetadata = fn(async () => {});

export const DefaultMoveRefreshRecovery: Story = {
  args: {
    organizerApi: createOrganizerStoryApi(undefined, organizeAccountNodes()),
  },
  render: (args) => (
    <AccountsPageStoryHarness
      initialMode="active"
      organizerApi={args.organizerApi}
      refreshConstraints={refreshMoveMetadata}
      expandGroups
    />
  ),
  name: "Default Move Refresh Recovery Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const api = args.organizerApi!;
    const original = api.move;
    const move = fn(original);
    api.move = move;
    try {
      const row = (
        await canvas.findByText("Checking", { exact: true })
      ).closest<HTMLElement>(".ag-row")!;
      const menu = await openRowActionsMenu(row);
      await userEvent.click(menu.getByRole("menuitem", { name: "Move To…" }));
      const modal = await body.findByRole("dialog", { name: "Move To…" });
      const dialog = within(modal);
      await dialog.findByLabelText("Destination");
      refreshMoveMetadata.mockClear().mockRejectedValue(new Error("Offline"));
      await userEvent.click(dialog.getByRole("button", { name: "Move" }));
      const warning = "Changes saved. Could not refresh the hierarchy.";
      await expect(await dialog.findByRole("alert")).toHaveTextContent(warning);
      await expect(refreshMoveMetadata).toHaveBeenCalledTimes(2);
      await expect(
        dialog.queryByLabelText("Destination"),
      ).not.toBeInTheDocument();
      await expect(dialog.getAllByRole("button")).toHaveLength(1);
      await userEvent.keyboard("{Escape}");
      const refresh = () =>
        dialog.getByRole("button", { name: "Refresh Choices" });
      await userEvent.click(refresh());
      await waitFor(() => expect(refreshMoveMetadata).toHaveBeenCalledTimes(3));
      await waitFor(() => expect(refresh()).toBeEnabled());
      await expect(dialog.getByRole("alert")).toHaveTextContent(warning);
      await expect(move).toHaveBeenCalledOnce();

      refreshMoveMetadata.mockResolvedValue(undefined);
      await userEvent.click(refresh());
      await waitFor(() => expect(modal).not.toBeInTheDocument());
      await expect(refreshMoveMetadata).toHaveBeenCalledTimes(4);
      await expect(move).toHaveBeenCalledOnce();
    } finally {
      api.move = original;
      refreshMoveMetadata.mockReset();
    }
  },
};
