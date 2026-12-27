import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { renderToReadableStream } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { DisplayLanguage } from "./i18n";
import { getRouter } from "./router";

// Mount only the two real routes needed for this request.
vi.mock("./routeTree.gen", async () => {
  const { Route: root } = await import("./routes/__root");
  const { Route: settings } = await import("./routes/user-settings");
  Object.assign(settings.options, {
    getParentRoute: () => root,
    path: "/user-settings",
  });
  return { routeTree: root.addChildren([settings]) };
});

vi.mock("@/server/home", () => ({ getUserAccountBooks: async () => [] }));
vi.mock("@/server/user-profile", () => ({
  getAuthenticatedUserLocale: async () => "en-CH",
  getAuthenticatedUserSettings: async () => ({
    name: "Ada Lovelace",
    avatarUrl: "",
    initials: "AL",
    locale: "en-CH",
  }),
}));

async function renderSettings(language?: DisplayLanguage) {
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: ["/user-settings"] }),
  });
  if (language) await router.options.context.i18n.changeLanguage(language);
  await router.load();
  const stream = await renderToReadableStream(
    <RouterProvider router={router} />,
  );
  await stream.allReady;
  return new Response(stream).text();
}

it("isolates the document language, title and heading across concurrent requests", async () => {
  const [english, german] = await Promise.all([
    renderSettings(),
    renderSettings("de"),
  ]);
  expect(english).toContain('<html lang="en"');
  expect(english).toContain("<title>User Settings · Cashfolio</title>");
  expect(english).toMatch(/<h2[^>]*>User Settings<\/h2>/);
  expect(german).toContain('<html lang="de"');
  expect(german).toContain("<title>Benutzereinstellungen · Cashfolio</title>");
  expect(german).toMatch(/<h2[^>]*>Benutzereinstellungen<\/h2>/);
});

it("restores the server language before the browser builds titles and renders", async () => {
  const server = getRouter();
  await server.options.context.i18n.changeLanguage("de");
  const state = await server.options.dehydrate!();
  expect(state).toEqual({ language: "de" });

  const browser = getRouter();
  expect(browser.options.context.i18n.language).toBe("en");
  await browser.options.hydrate!(state);
  expect(browser.options.context.i18n.t("userSettings:heading")).toBe(
    "Benutzereinstellungen",
  );
});
