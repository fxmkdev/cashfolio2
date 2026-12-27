import { I18nextProvider } from "react-i18next";
import { createAppI18n } from "@/i18n";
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
function render(
  data: Awaited<ReturnType<typeof getMembers>>,
  language: "en" | "de" = "en",
) {
  route.data = data;
  const Page = route.component!;
  return renderToStaticMarkup(
    <I18nextProvider i18n={createAppI18n(language)}>
      <MantineProvider>
        <Page />
      </MantineProvider>
    </I18nextProvider>,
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

it("localizes missing names without replacing user names that look like roles", () => {
  const viewer = render({ role: "VIEWER", ownerName: null }, "de");
  expect(viewer).toContain("Kontenbuch verlassen");
  expect(viewer).toContain("Lesezugriff");
  expect(viewer).not.toContain("Owner");
  const owner = render(
    {
      role: "OWNER",
      ownerName: null,
      enabled: true,
      viewers: [
        { id: "a", name: "Owner", email: null },
        { id: "b", name: null, email: null },
      ],
      invitations: [],
    },
    "de",
  );
  expect(owner).toContain("Owner");
  expect(owner).toContain("Person ohne Namen");
  expect(owner).toContain("Zugriff entziehen");
});
