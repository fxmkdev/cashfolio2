import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import type { getMembers } from "@/server/book-sharing";

const route = vi.hoisted(() => ({
  component: undefined as ComponentType | undefined,
  data: undefined as Awaited<ReturnType<typeof getMembers>> | undefined,
}));
vi.mock("@/server/book-sharing", () => ({}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({}),
  createFileRoute:
    () =>
    ({ component }: { component: ComponentType }) => {
      route.component = component;
      return {
        useParams: () => ({ accountBookId: "book" }),
        useLoaderData: () => route.data,
      };
    },
}));
import "./members";
function render(data: Awaited<ReturnType<typeof getMembers>>) {
  route.data = data;
  const Page = route.component!;
  return renderToStaticMarkup(
    <MantineProvider>
      <Page />
    </MantineProvider>,
  );
}
it("shows the Owner and Leave action without membership controls for Viewers", () => {
  const html = render({ role: "VIEWER", ownerName: "Alice" });
  expect(html).toContain("Alice");
  expect(html).toContain("Leave Account Book");
  expect(html).not.toContain("Email Address");
  expect(html).not.toContain("Revoke Access");
  expect(html).not.toContain("Create Invitation Link");
});
it("lets the Owner manage access and pending links", () => {
  const html = render({
    role: "OWNER",
    ownerName: "Alice",
    enabled: true,
    viewers: [{ id: "b", name: "Bob", email: "bob@example.test" }],
    invitations: [
      {
        id: "i",
        email: "other@example.test",
        expiresAt: "2027-01-01T00:00:00Z",
      },
    ],
  });
  for (const text of [
    "Revoke Access",
    "Create Invitation Link",
    "Replace Link",
    "Cancel Invitation",
    "bob@example.test",
    "other@example.test",
  ])
    expect(html).toContain(text);
  expect(html).not.toContain("Leave Account Book");
});
