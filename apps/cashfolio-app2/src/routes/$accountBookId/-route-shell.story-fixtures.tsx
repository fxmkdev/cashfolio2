import type { ReactNode } from "react";
import { Box, Text, Title } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { useRouterState } from "@tanstack/react-router";
import { AccountBookShell } from "./-account-book-shell";
import { DESKTOP_RAIL_COLLAPSED_STORAGE_KEY } from "./-route-helpers";

const STORYBOOK_ACCOUNT_BOOK_ID = "storybook-book";

function getHeadingLabel(pathname: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const section = segments[1];

  if (section === "transactions") return "Transactions";
  if (section === "dashboard") return "Dashboard";
  if (section === "history") return "History";
  if (section === "securities") return "Security Search";
  if (section === "categories") return "Categories";
  if (section === "asset-classes") return "Asset Classes";
  if (section === "settings") return "Settings";
  if (section === "accounts") return "Accounts";

  return "Accounts";
}

export function AccountBookShellSmokeHarness({
  children,
  neutralLedger = false,
  canAccessAdmin = true,
}: {
  children?: ReactNode;
  neutralLedger?: boolean;
  canAccessAdmin?: boolean;
}) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const href = useRouterState({
    select: (state) => state.location.href,
  });
  const search = useRouterState({
    select: (state) => state.location.search,
  });
  const accountBookId =
    pathname.split("/").filter(Boolean)[0] ?? STORYBOOK_ACCOUNT_BOOK_ID;

  return (
    <>
      <Notifications />
      <AccountBookShell
        userSecurityUrl="https://tenant.logto.app/account/security"
        accountBookId={accountBookId}
        canAccessAdmin={canAccessAdmin}
        currentHref={href}
        accountBooks={[
          { id: "storybook-book", name: "Storybook Book" },
          { id: "storybook-alt-book", name: "Storybook Alt Book" },
        ]}
        appVersion="storybook"
        userProfile={{
          displayName: "Storybook User",
          avatarUrl: null,
          initials: "SU",
        }}
        pathname={pathname}
        activeSection={neutralLedger ? null : undefined}
        accountsLinkSearch={{ tab: "BALANCE", mode: "active" }}
        periodLinkSearch={{}}
      >
        {children ?? (
          <Box px="xl" py="xl">
            <Title order={2}>
              {neutralLedger ? "Opening Balances" : getHeadingLabel(pathname)}
            </Title>
            <Text data-testid="router-path">{pathname}</Text>
            <Text data-testid="router-search">{JSON.stringify(search)}</Text>
          </Box>
        )}
      </AccountBookShell>
    </>
  );
}

export function resetDesktopRailPreference() {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    window.localStorage.removeItem(DESKTOP_RAIL_COLLAPSED_STORAGE_KEY);
  } catch {
    // Ignore blocked storage in Storybook sandboxes.
  }

  return {};
}

export function readDesktopRailPreference() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage.getItem(DESKTOP_RAIL_COLLAPSED_STORAGE_KEY);
  } catch {
    return null;
  }
}
