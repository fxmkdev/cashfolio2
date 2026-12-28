import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, test } from "vitest";
import { pendingImport, trackImportArrival } from "./-import-arrival";

test("the confirmation belongs to one ledger entry, including retries, and expires when leaving", async () => {
  const root = createRootRoute();
  const ledger = createRoute({
    getParentRoute: () => root,
    path: "/$accountBookId/$accountId",
    validateSearch: (search: { period?: string; transactionId?: string }) =>
      search,
    loader: ({ location }) => pendingImport(location) ?? null,
  });
  const upload = createRoute({
    getParentRoute: () => root,
    path: "/$accountBookId/$accountId/import-statement",
  });
  const history = createMemoryHistory({
    initialEntries: ["/book/cash/import-statement"],
  });
  const router = createRouter({
    routeTree: root.addChildren([ledger, upload]),
    history,
    isServer: false,
    origin: "http://localhost",
  });
  await router.load();
  trackImportArrival(router, {
    accountBookId: "book",
    accountId: "cash",
    period: "2026-01",
    transactionId: "saved",
  });
  await router.navigate({
    to: "/$accountBookId/$accountId",
    params: { accountBookId: "book", accountId: "cash" },
    search: { period: "2026-01" },
  });
  expect(router.state.matches.at(-1)?.loaderData).toBe("saved");
  expect(pendingImport(router.state.location)).toBe("saved");
  await router.invalidate({ sync: true });
  expect(pendingImport(router.state.location)).toBe("saved");
  history.back();
  await router.load();
  expect(pendingImport(router.state.location)).toBeUndefined();
  history.forward();
  await router.load();
  expect(router.state.location.pathname).toBe("/book/cash");
  expect(pendingImport(router.state.location)).toBeUndefined();
});
