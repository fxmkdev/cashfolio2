import { AsyncLocalStorage } from "node:async_hooks";
import {
  createMemoryHistory,
  createRoute,
  RouterProvider,
} from "@tanstack/react-router";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getRouter } from "./router";

const request = new AsyncLocalStorage<Request>();
const findUnique = vi.hoisted(() => vi.fn());
const getCookie = vi.hoisted(() => vi.fn());
vi.mock("@/prisma.server", () => ({ prisma: { authSession: { findUnique } } }));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => request.getStore(),
  getCookie,
  setResponseHeader: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: (handler: () => unknown) => handler,
  createServerFn: () => ({ handler: (handler: () => unknown) => handler }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de,es");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

vi.mock("./routeTree.gen", async () => {
  const { Route: root } = await import("./routes/__root");
  const { Route: settings } = await import("./routes/user-settings");
  Object.assign(settings.options, {
    getParentRoute: () => root,
    path: "/user-settings",
  });
  const admin = createRoute({
    getParentRoute: () => root,
    path: "/admin",
    component: () => null,
  });
  const users = createRoute({
    getParentRoute: () => admin,
    path: "users",
  });
  const unavailable = createRoute({
    getParentRoute: () => root,
    path: "/unavailable",
    loader: () => {
      throw new Error("private diagnostics");
    },
  });
  return {
    routeTree: root.addChildren([
      settings,
      admin.addChildren([users]),
      unavailable,
    ]),
  };
});

vi.mock("@/server/home", () => ({ getUserAccountBooks: async () => [] }));
vi.mock("@/server/user-profile", () => ({
  getAuthenticatedUserSettings: async () => ({
    name: "Ada Lovelace",
    avatarUrl: "",
    initials: "AL",
    locale: "en-CH",
    language: null,
    enabledLanguages: ["en", "de", "es"],
    profileAvailable: true,
  }),
}));

async function loadPage(header: string, path = "/user-settings") {
  const router = getRouter();
  router.update({
    context: router.options.context,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  await request.run(
    new Request("https://app.example.test" + path, {
      headers: { "accept-language": header },
    }),
    () => router.load(),
  );
  return router;
}

async function render(router: ReturnType<typeof getRouter>) {
  const stream = await renderToReadableStream(
    <RouterProvider router={router} />,
  );
  await stream.allReady;
  return new Response(stream).text();
}

it("isolates the document language, title and heading across concurrent requests", async () => {
  const [english, spanish, german] = await Promise.all([
    loadPage("en").then(render),
    loadPage("es-MX").then(render),
    loadPage("fr-CH, de;q=0.8").then(render),
  ]);
  expect(english).toContain('<html lang="en"');
  expect(english).toContain("<title>User Settings · Cashfolio</title>");
  expect(english).toMatch(/<h2[^>]*>User Settings<\/h2>/);
  expect(spanish).toContain('<html lang="es"');
  expect(spanish).toContain(
    "<title>Configuración de usuario · Cashfolio</title>",
  );
  expect(spanish).toMatch(/<h2[^>]*>Configuración de usuario<\/h2>/);
  expect(german).toContain('<html lang="de"');
  expect(german).toContain("<title>Benutzereinstellungen · Cashfolio</title>");
  expect(german).toMatch(/<h2[^>]*>Benutzereinstellungen<\/h2>/);
});

it("restores the server language before the browser builds titles and renders", async () => {
  const server = await loadPage("de-AT");
  const state = await server.options.dehydrate!();
  expect(state).toEqual({ language: "de" });

  const browser = getRouter();
  expect(browser.options.context.i18n.language).toBe("en");
  await browser.options.hydrate!(state);
  expect(browser.options.context.i18n.t("userSettings:heading")).toBe(
    "Benutzereinstellungen",
  );
});

it.each([
  ["es", "Página no disponible", "Ir a la aplicación"],
  ["de", "Seite nicht verfügbar", "Zur App"],
  ["en", "Page Unavailable", "Go to App"],
])("renders a safe route failure in %s", async (language, heading, action) => {
  const html = await render(await loadPage(language, "/unavailable"));
  expect(html).toContain(heading);
  expect(html).toContain(action);
  expect(html).not.toContain("private diagnostics");
});

it("renders an anonymous 404 without requiring a session", async () => {
  const router = await loadPage("de-CH", "/missing");
  const html = await render(router);
  expect(html).toContain('<html lang="de"');
  expect(html).toContain("Seite nicht gefunden");
  expect(html).toContain("Zur App");
  expect(html).toContain("404");
  expect(findUnique).not.toHaveBeenCalled();
});

it("skips session lookups when only English is available", async () => {
  vi.stubEnv("ENABLED_UI_LANGUAGES", undefined);
  const html = await render(await loadPage("de", "/missing"));
  expect(html).toContain('<html lang="en"');
  expect(getCookie).not.toHaveBeenCalled();
  expect(findUnique).not.toHaveBeenCalled();
});

it("keeps the 404 usable if the preference store is unavailable", async () => {
  getCookie.mockReturnValue("a".repeat(43));
  findUnique.mockRejectedValue(new Error("unavailable"));
  const html = await render(await loadPage("de", "/missing"));
  expect(html).toContain('<html lang="en"');
  expect(html).toContain("Page Not Found");
  expect(html).toContain("404");
});

it.each([
  [false, false, "en"],
  [true, false, "de"],
  [false, true, "de"],
] as const)(
  "checks the session before using saved English (expired %s, deleting %s)",
  async (expired, deletionPending, language) => {
    getCookie.mockReturnValue("a".repeat(43));
    findUnique.mockResolvedValue({
      user: { language: "en", deletionPending },
      expiresAt: new Date("2100-01-01"),
      idleExpiresAt: new Date(expired ? "2000-01-01" : "2100-01-01"),
    });
    const router = await loadPage("de");
    await router.options.context.initializeLanguage();
    expect(findUnique).toHaveBeenCalledOnce();
    expect(router.options.context.i18n.language).toBe(language);
  },
);

it("keeps admin in English without changing the customer language", async () => {
  const router = await loadPage("de", "/admin");
  expect(await render(router)).toContain('<html lang="en"');
  expect(await router.options.dehydrate!()).toEqual({ language: "de" });
});

it("uses the request language for a standalone 404 under an Admin path", async () => {
  const router = await loadPage("de-CH", "/admin/users/unknown/extra");
  const html = await render(router);
  expect(html).toContain('<html lang="de"');
  expect(html).toContain("Seite nicht gefunden");
  expect(await router.options.dehydrate!()).toEqual({ language: "de" });
});
