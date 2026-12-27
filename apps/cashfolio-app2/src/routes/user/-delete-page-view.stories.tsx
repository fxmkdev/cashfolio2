import type { Meta, StoryObj } from "@storybook/react-vite";
import { Text } from "@mantine/core";
import { useRouterState } from "@tanstack/react-router";
import { expect, userEvent, within } from "storybook/test";
import { UserDeletePageView } from "./-delete-page-view";

const preview = {
  displayName: "Ada",
  accountBooksToDelete: [{ id: "private", name: "Private Book" }],
  accountBooksToUnlink: [{ id: "shared", name: "Shared Book" }],
};

function UserDeleteRouteSmoke() {
  const location = useRouterState({ select: (state) => state.location });
  const deleted =
    new URLSearchParams(location.searchStr).get("deleted") === "1";
  return (
    <>
      <UserDeletePageView
        deleted={deleted}
        preview={deleted ? null : preview}
      />
      <Text data-testid="router-href">{location.href}</Text>
    </>
  );
}

const meta = {
  title: "Screens/User/Delete",
  component: UserDeletePageView,
  parameters: {
    layout: "fullscreen",
    controls: { disable: true },
    router: { initialPath: "/user/delete" },
  },
  args: { deleted: false, preview },
  decorators: [
    (Story) => (
      <div onSubmit={(event) => event.preventDefault()}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof UserDeletePageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MixedBooksView: Story = {
  name: "Mixed Books Playground",
  tags: ["!regression"],
  play: undefined,
};

export const MixedBooks: Story = {
  ...MixedBooksView,
  name: "Mixed Books Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Private Book")).toBeVisible();
    await expect(canvas.getByText("Shared Book")).toBeVisible();
    const button = canvas.getByRole("button", {
      name: "Delete My Cashfolio Account",
    });
    await expect(button.closest("form")).toHaveAttribute(
      "action",
      "/user/delete",
    );
    await expect(button.closest("form")).toHaveAttribute("method", "post");
    await userEvent.click(button);
    await expect(
      canvas.getByRole("heading", { name: "Delete Your Cashfolio Account" }),
    ).toBeVisible();
  },
};

export const SharedBookOwner: Story = {
  args: {
    preview: {
      ...preview,
      accountBooksToDelete: [{ id: "home", name: "Household", viewerCount: 2 }],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/shared books will be deleted for everyone/),
    ).toBeVisible();
    await expect(canvas.getByText(/2 Viewers will lose access/)).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "Account Books You’ll Leave" }),
    ).toBeVisible();
    await expect(canvas.getByText("Shared Book")).toBeVisible();
  },
};

export const GermanSharedBooks: Story = {
  globals: { language: "de" },
  tags: ["regression", "!autodocs"],
  args: {
    preview: {
      displayName: null,
      accountBooksToDelete: [
        { id: "home", name: "Household", viewerCount: 1 },
        { id: "work", name: "Business", viewerCount: 2 },
      ],
      accountBooksToUnlink: [],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(/Sie löschen Ihr Cashfolio-Konto dauerhaft/),
    ).toBeVisible();
    await expect(canvas.getByText(/für alle gelöscht/)).toBeVisible();
    await expect(
      canvas.getByText(/1 Person verliert den Lesezugriff/),
    ).toBeVisible();
    await expect(
      canvas.getByText(/2 Personen verlieren den Lesezugriff/),
    ).toBeVisible();
    const button = canvas.getByRole("button", {
      name: "Mein Cashfolio-Konto löschen",
    });
    await expect(button.closest("form")).toHaveFormValues({
      sharedBookImpact: '[["home",1],["work",2]]',
    });
  },
};

export const OnlyPrivateBooks: Story = {
  args: { preview: { ...preview, accountBooksToUnlink: [] } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("You have no books to leave."),
    ).toBeVisible();
  },
};

export const OnlySharedBooks: Story = {
  args: { preview: { ...preview, accountBooksToDelete: [] } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("No account books will be deleted."),
    ).toBeVisible();
  },
};

export const NoBooks: Story = {
  args: {
    preview: { ...preview, accountBooksToDelete: [], accountBooksToUnlink: [] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("No account books will be deleted."),
    ).toBeVisible();
    await expect(canvas.getByText("You have no books to leave.")).toBeVisible();
  },
};

export const Deleted: Story = {
  args: { deleted: true, preview: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Cashfolio account deleted" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

export const RouteSmoke: Story = {
  parameters: { router: { initialPath: "/user/delete?deleted=1" } },
  render: () => <UserDeleteRouteSmoke />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("router-href")).toHaveTextContent(
      "/user/delete?deleted=1",
    );
    await expect(
      canvas.getByRole("heading", { name: "Cashfolio account deleted" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
  name: "Route Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};
