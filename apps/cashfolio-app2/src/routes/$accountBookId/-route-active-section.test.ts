import { describe, expect, it } from "vitest";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import {
  titleNames,
  getAccountsLinkSearch,
  getCategoriesLinkSearch,
  getActiveSection,
  parseDesktopRailCollapsedPreference,
} from "./-route-helpers";

it("resolves a tab title from the parent book during server rendering", () => {
  const matches = [
    {
      routeId: "/$accountBookId",
      loaderData: {
        bookNames: {
          languages: ["en", "es"],
          accounts: [
            {
              id: "r",
              groupId: null,
              name: "Rent",
              nameTranslations: { es: "Alquiler" },
            },
          ],
          groups: [],
        },
      },
    },
  ];
  expect(titleNames(matches, "es")?.account("r", "Rent")).toBe("Alquiler");
  expect(titleNames([], "es")).toBeUndefined();
});

describe("parseDesktopRailCollapsedPreference", () => {
  it("defaults to expanded unless the stored preference is explicitly collapsed", () => {
    expect(parseDesktopRailCollapsedPreference(null)).toBe(false);
    expect(parseDesktopRailCollapsedPreference("false")).toBe(false);
    expect(parseDesktopRailCollapsedPreference("invalid")).toBe(false);
    expect(parseDesktopRailCollapsedPreference("true")).toBe(true);
  });
});

describe("getActiveSection", () => {
  it("marks accounts section as active for accounts and ledger paths", () => {
    const accountBookId = "book-1";

    expect(
      getActiveSection({
        pathname: "/book-1/accounts",
        accountBookId,
      }),
    ).toBe("accounts");
    expect(
      getActiveSection({
        pathname: "/book-1/account-cash",
        accountBookId,
        matches: [
          {
            routeId: "/$accountBookId/$accountId",
            account: {
              id: "account-cash",
              type: AccountType.BALANCE,
              equityAccountSubtype: null,
              isActive: true,
            },
          },
        ],
      }),
    ).toBe("accounts");
  });

  it.each([
    [EquityAccountSubtype.INCOME, "categories"],
    [EquityAccountSubtype.EXPENSE, "categories"],
    [EquityAccountSubtype.GAIN_LOSS, null],
    [EquityAccountSubtype.OPENING_BALANCES, null],
  ] as const)(
    "resolves the sidebar section for %s ledgers",
    (equityAccountSubtype, expected) => {
      expect(
        getActiveSection({
          pathname: "/book-1/equity",
          accountBookId: "book-1",
          matches: [
            {
              routeId: "/$accountBookId/$accountId",
              account: {
                id: "equity",
                type: AccountType.EQUITY,
                equityAccountSubtype,
                isActive: true,
              },
            },
          ],
        }),
      ).toBe(expected);
    },
  );

  it("leaves unresolved and stale ledger data unselected", () => {
    expect(
      getActiveSection({ pathname: "/book-1/equity", accountBookId: "book-1" }),
    ).toBeNull();
    expect(
      getActiveSection({
        pathname: "/book-1/equity",
        accountBookId: "book-1",
        matches: [
          {
            routeId: "/$accountBookId/$accountId",
            account: {
              id: "cash",
              type: AccountType.BALANCE,
              equityAccountSubtype: null,
              isActive: true,
            },
          },
        ],
      }),
    ).toBeNull();
  });

  it("supports liability and nested ledger routes", () => {
    expect(
      getActiveSection({
        pathname: "/book-1/card/import-statement",
        accountBookId: "book-1",
        matches: [
          {
            routeId: "/$accountBookId/$accountId",
            account: {
              id: "card",
              type: AccountType.BALANCE,
              equityAccountSubtype: null,
              isActive: false,
            },
          },
        ],
      }),
    ).toBe("accounts");
  });

  it("marks transactions section for transactions routes", () => {
    expect(
      getActiveSection({
        pathname: "/book-1/transactions",
        accountBookId: "book-1",
      }),
    ).toBe("transactions");
  });

  it("marks Dashboard active when entering the book or opening an old link", () => {
    for (const pathname of ["/book-1", "/book-1/report"]) {
      expect(getActiveSection({ pathname, accountBookId: "book-1" })).toBe(
        "dashboard",
      );
    }
  });

  it("marks dashboard section as active for nested dashboard routes", () => {
    expect(
      getActiveSection({
        pathname: "/book-1/dashboard",
        accountBookId: "book-1",
      }),
    ).toBe("dashboard");
    expect(
      getActiveSection({
        pathname: "/book-1/dashboard/gains-losses/account-cash",
        accountBookId: "book-1",
      }),
    ).toBe("dashboard");
  });

  it("marks history section for its top-level route", () => {
    expect(
      getActiveSection({
        pathname: "/book-1/history",
        accountBookId: "book-1",
      }),
    ).toBe("history");
  });

  it("marks settings section for the settings route", () => {
    expect(
      getActiveSection({
        pathname: "/book-1/settings",
        accountBookId: "book-1",
      }),
    ).toBe("settings");
  });
});

describe("getCategoriesLinkSearch", () => {
  function search(
    subtype: EquityAccountSubtype,
    href?: string,
    isActive = true,
    categoryStatus?: { id: string; isActive: boolean },
  ) {
    return getCategoriesLinkSearch({
      accountBookId: "book",
      matches: [
        {
          routeId: "/$accountBookId/$accountId",
          account: {
            id: "current",
            type: AccountType.EQUITY,
            equityAccountSubtype: subtype,
            isActive,
          },
        },
      ],
      ledgerReturnTarget: href ? { href, label: "Categories" } : undefined,
      categoryStatus,
    });
  }
  it("applies a refreshed status only to the matching ledger", () => {
    const archived = { id: "current", isActive: false };
    expect(
      search("EXPENSE", "/book/report", true, archived)?.showArchived,
    ).toBe(true);
    expect(
      search("EXPENSE", "/book/report", true, { ...archived, id: "previous" })
        ?.showArchived,
    ).toBe(false);
    expect(
      search("INCOME", undefined, false, { id: "current", isActive: true })
        ?.showArchived,
    ).toBe(false);
  });
  it("follows the displayed category while keeping the source list's archive setting", () => {
    expect(
      search("EXPENSE", "/book/categories?tab=EQUITY-INCOME&showArchived=true"),
    ).toEqual({
      tab: "EQUITY-EXPENSE",
      showArchived: true,
    });
    expect(search("INCOME", undefined, false)).toEqual({
      tab: "EQUITY-INCOME",
      showArchived: true,
    });
    expect(search("GAIN_LOSS")).toBeUndefined();
  });
  it.each([
    "/book/cash?showArchived=true",
    "/other/categories?showArchived=true",
    "/book/categories?showArchived=false",
  ])("does not infer archive visibility from %s", (href) => {
    expect(search("EXPENSE", href)).toEqual({
      tab: "EQUITY-EXPENSE",
      showArchived: false,
    });
  });
});

describe("getAccountsLinkSearch", () => {
  it("does not send the primary Accounts link into categories", () => {
    expect(
      getAccountsLinkSearch({
        locationSearch: { tab: "EQUITY-INCOME", mode: "archived" },
        matches: [],
      }),
    ).toEqual({ tab: "BALANCE", mode: "active" });
    expect(
      getActiveSection({
        pathname: "/book-1/categories",
        accountBookId: "book-1",
      }),
    ).toBe("categories");
    expect(
      getActiveSection({
        pathname: "/book-1/asset-classes",
        accountBookId: "book-1",
      }),
    ).toBe("asset-classes");
  });
  it("preserves explicit accounts search context when tab/mode are in the URL", () => {
    expect(
      getAccountsLinkSearch({
        locationSearch: { tab: "BALANCE", mode: "archived" },
        matches: [],
      }),
    ).toEqual({
      tab: "BALANCE",
      mode: "active",
    });
  });

  it("derives accounts tab/mode from current ledger match when URL search has no accounts context", () => {
    expect(
      getAccountsLinkSearch({
        locationSearch: {},
        matches: [
          {
            routeId: "/$accountBookId/$accountId",
            account: {
              type: AccountType.EQUITY,
              equityAccountSubtype: EquityAccountSubtype.EXPENSE,
              isActive: false,
            },
          },
        ],
      }),
    ).toEqual({
      tab: "BALANCE",
      mode: "active",
    });
  });

  it("keeps compatibility with nested ledger route id form", () => {
    expect(
      getAccountsLinkSearch({
        locationSearch: {},
        matches: [
          {
            routeId: "/$accountId",
            account: {
              type: AccountType.BALANCE,
              equityAccountSubtype: null,
              isActive: true,
            },
          },
        ],
      }),
    ).toEqual({
      tab: "BALANCE",
      mode: "active",
    });
  });

  it("keeps selected tab when mode is omitted and defaults mode to active", () => {
    expect(
      getAccountsLinkSearch({
        locationSearch: { tab: "BALANCE" },
        matches: [],
      }),
    ).toEqual({
      tab: "BALANCE",
      mode: "active",
    });
  });

  it("falls back to default accounts context when no valid context is available", () => {
    expect(
      getAccountsLinkSearch({
        locationSearch: {},
        matches: [],
      }),
    ).toEqual({
      tab: "BALANCE",
      mode: "active",
    });
  });
});
