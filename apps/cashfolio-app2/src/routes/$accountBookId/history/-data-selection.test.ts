import { describe, expect, it, vi } from "vitest";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import {
  getHistoryDataSelection,
  selectHistoryDisplayScopes,
} from "./-data-selection";
import { historyBatch } from "./-history-loading.test-support";
import { buildHistoryScopeNormalization } from "./-page-navigation";
import { parseHistorySearch } from "./-page-types";

function createHistoryRouter(initialEntry = "/book/history") {
  const loader = vi.fn(() => ({ reloadKey: "test-key" }));
  const root = createRootRoute();
  const route = createRoute({
    getParentRoute: () => root,
    path: "/$accountBookId/history",
    validateSearch: parseHistorySearch,
    loaderDeps: ({ search }) => getHistoryDataSelection(search),
    loader,
  });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    isServer: false,
    origin: "http://localhost",
  });
  return { router, loader };
}

describe("History router data identity", () => {
  it.each([
    ["explicit-account:cash", "gain-loss-account:cash"],
    ["unit-account:fx:USD:cash", "gain-loss-account:cash"],
    ["unit-account:fx:EUR:cash", null],
  ] as const)(
    "normalizes inactive %s only after backfill without reloading Income",
    async (legacy, expected) => {
      const { router, loader } = createHistoryRouter(
        `/book/history?metric=income&gainLossScope=${legacy}`,
      );
      await router.load();
      const search = parseHistorySearch(router.state.location.search);
      const recent = historyBatch(["2026-02"], "2026-02");
      const partial = selectHistoryDisplayScopes(recent, search, false);
      expect(
        buildHistoryScopeNormalization({
          search,
          scopeSelection: partial.scopeSelection,
        }),
      ).toBeUndefined();

      const full = historyBatch(["2026-01", "2026-02"]);
      full.scopeOptions.gainsLosses.push({
        value: "gain-loss-account:cash",
        label: "Cash",
        kind: "gainLoss",
        accountId: "cash",
        legacyValues: ["explicit-account:cash", "unit-account:fx:USD:cash"],
      });
      const { scopeSelection } = selectHistoryDisplayScopes(full, search, true);
      const navigation = buildHistoryScopeNormalization({
        search,
        scopeSelection,
      });
      expect(navigation?.replace).toBe(true);
      await router.navigate({
        to: "/$accountBookId/history",
        params: { accountBookId: "book" },
        ...navigation,
      });
      const params = new URLSearchParams(router.state.location.searchStr);
      expect(params.get("metric")).toBe("income");
      expect(params.get("gainLossScope")).toBe(expected);
      expect(loader).toHaveBeenCalledOnce();
    },
  );

  it("retains the loader key across aggregate views and reloads on invalidation or a concrete scope", async () => {
    const { router, loader } = createHistoryRouter();
    await router.load();
    expect(loader).toHaveBeenCalledOnce();
    for (const metric of [
      "income",
      "expenses",
      "assets",
      "liabilities",
      "netWorth",
      "totalReturn",
    ] as const)
      await router.navigate({
        to: "/$accountBookId/history",
        params: { accountBookId: "book" },
        search: { metric },
      });
    expect(loader).toHaveBeenCalledOnce();
    await router.invalidate();
    expect(loader).toHaveBeenCalledTimes(2);
    await router.navigate({
      to: "/$accountBookId/history",
      params: { accountBookId: "book" },
      search: { metric: "income", incomeScope: "account:income" },
    });
    expect(loader).toHaveBeenCalledTimes(3);
  });
});
