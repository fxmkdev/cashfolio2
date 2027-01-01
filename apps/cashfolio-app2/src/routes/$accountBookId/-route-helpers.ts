import { bookNames, type BookNamesData } from "@/shared/accounts/book-names";
import type { CategoryLedgerStatus } from "./-category-ledger-status";
import { isBalanceAccount } from "@/shared/accounts/account-presentation";
import {
  parseLedgerReturnTarget,
  ledgerReturnSection,
} from "@/shared/navigation/ledger-navigation";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";
import {
  type AccountsMode,
  type TabValue,
} from "@/shared/accounts/account-tabs";

// Route head callbacks run outside the React providers. Read the same parent
// loader snapshot as BookNamesProvider without another request.
export function titleNames(
  matches: readonly { routeId: string; loaderData?: unknown }[],
  language: string,
) {
  const parent = matches.find((m) => m.routeId === "/$accountBookId")
    ?.loaderData as { bookNames: BookNamesData } | undefined;
  return parent?.bookNames ? bookNames(parent.bookNames, language) : undefined;
}

export type AccountBookSection =
  | "transactions"
  | "accounts"
  | "dashboard"
  | "categories"
  | "asset-classes"
  | "settings"
  | "securities"
  | "history"
  | "user-settings";

export type AccountsLinkSearch = {
  tab: TabValue;
  mode: AccountsMode;
};

export type CategoriesLinkSearch = {
  tab: "EQUITY-INCOME" | "EQUITY-EXPENSE";
  showArchived: boolean;
};

export const DESKTOP_RAIL_COLLAPSED_STORAGE_KEY =
  "cashfolio:accountBookShell:desktopRailCollapsed";

const DEFAULT_ACCOUNTS_LINK_SEARCH: AccountsLinkSearch = {
  tab: "BALANCE",
  mode: "active",
};

const LEDGER_ROUTE_IDS = new Set([
  "/$accountBookId/$accountId",
  "/$accountBookId/$accountId/",
  "/$accountId",
]);

type RouterMatchSnapshot = {
  routeId: string;
  account: unknown;
};

export function parseDesktopRailCollapsedPreference(
  storedValue: string | null,
): boolean {
  return storedValue === "true";
}

export function getActiveSection(args: {
  pathname: string;
  accountBookId: string;
  matches?: readonly RouterMatchSnapshot[];
}): AccountBookSection | null {
  const segments = args.pathname.split("/").filter(Boolean);
  if (segments[0] !== args.accountBookId) {
    return "accounts";
  }

  const section = segments[1];
  if (section === "transactions") return "transactions";
  if (!section || section === "dashboard" || section === "report")
    return "dashboard";
  if (section === "categories" || section === "asset-classes") return section;
  if (section === "settings") return "settings";
  if (section === "user-settings") return "user-settings";
  if (section === "securities") return "securities";
  if (section === "history") return "history";
  if (section === "accounts") return "accounts";
  const ledger = args.matches?.find((match) =>
    LEDGER_ROUTE_IDS.has(match.routeId),
  );
  if (
    !ledger ||
    !isLedgerAccount(ledger.account) ||
    !("id" in ledger.account) ||
    ledger.account.id !== section
  )
    return null;
  if (isBalanceAccount(ledger.account)) return "accounts";
  const subtype = ledger.account.equityAccountSubtype;
  return subtype === EquityAccountSubtype.INCOME ||
    subtype === EquityAccountSubtype.EXPENSE
    ? "categories"
    : null;
}

export function getPeriodLinkSearch(search: Record<string, unknown>): {
  period?: string;
} {
  return typeof search.period === "string" ? { period: search.period } : {};
}

function isLedgerAccount(value: unknown): value is {
  type: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
  isActive: boolean;
} {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as {
    type?: unknown;
    equityAccountSubtype?: unknown;
    isActive?: unknown;
  };

  const hasValidType =
    candidate.type === AccountType.BALANCE ||
    candidate.type === AccountType.EQUITY;
  const hasValidEquitySubtype =
    candidate.equityAccountSubtype === null ||
    candidate.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS ||
    candidate.equityAccountSubtype === EquityAccountSubtype.OPENING_BALANCES ||
    candidate.equityAccountSubtype === EquityAccountSubtype.INCOME ||
    candidate.equityAccountSubtype === EquityAccountSubtype.EXPENSE;

  return (
    hasValidType &&
    hasValidEquitySubtype &&
    typeof candidate.isActive === "boolean"
  );
}

export function hasLedgerAccountLoaderData(value: unknown): value is {
  account: {
    type: AccountType;
    equityAccountSubtype: EquityAccountSubtype | null;
    isActive: boolean;
  };
} {
  if (typeof value !== "object" || value === null || !("account" in value)) {
    return false;
  }

  const account = (value as { account: unknown }).account;
  return isLedgerAccount(account);
}

export function getAccountsLinkSearch(_args: {
  locationSearch: Record<string, unknown>;
  matches: readonly RouterMatchSnapshot[];
}): AccountsLinkSearch {
  return DEFAULT_ACCOUNTS_LINK_SEARCH;
}

export function getCategoriesLinkSearch({
  accountBookId,
  matches,
  ledgerReturnTarget,
  categoryStatus,
}: {
  accountBookId: string;
  matches: readonly RouterMatchSnapshot[];
  ledgerReturnTarget: unknown;
  categoryStatus?: CategoryLedgerStatus;
}): CategoriesLinkSearch | undefined {
  const account = matches.find((match) =>
    LEDGER_ROUTE_IDS.has(match.routeId),
  )?.account;
  if (!isLedgerAccount(account) || isBalanceAccount(account)) return;
  const subtype = account.equityAccountSubtype;
  if (
    subtype !== EquityAccountSubtype.INCOME &&
    subtype !== EquityAccountSubtype.EXPENSE
  )
    return;
  const source = parseLedgerReturnTarget(ledgerReturnTarget, accountBookId);
  const isActive =
    categoryStatus && "id" in account && categoryStatus.id === account.id
      ? categoryStatus.isActive
      : account.isActive;
  const fromArchivedList =
    source !== null &&
    ledgerReturnSection(source.href) === "Categories" &&
    new URL(source.href, "https://cashfolio.local").searchParams.get(
      "showArchived",
    ) === "true";
  return {
    tab: `EQUITY-${subtype}`,
    showArchived: !isActive || fromArchivedList,
  };
}
