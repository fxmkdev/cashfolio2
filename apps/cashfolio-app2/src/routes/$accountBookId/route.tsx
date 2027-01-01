import { pendingImport } from "./-import-arrival";
import { useState } from "react";
import {
  CategoryLedgerStatusContext,
  type CategoryLedgerStatus,
} from "./-category-ledger-status";
import { getBookNames } from "@/server/accounts";
import { BookNamesProvider } from "@/book-names-context";
import { BookRoleContext } from "@/components/book-role";
import { getBookRole } from "@/server/book-sharing";
import { ReturnFeatureFlagsProvider } from "@/components/account-returns/return-feature-flags-context";
import { AssetClassProvider } from "@/classification-context";
import { getAssetClassNodes } from "@/server/classifications";
import {
  createFileRoute,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { AccountBookShell } from "./-account-book-shell";
import { UserLocaleProvider } from "@/user-locale-context";
import {
  getActiveSection,
  getAccountsLinkSearch,
  getCategoriesLinkSearch,
  getPeriodLinkSearch,
  hasLedgerAccountLoaderData,
} from "./-route-helpers";

export const Route = createFileRoute("/$accountBookId")({
  // A same-URL ledger retry would otherwise also reload this stale shell.
  shouldReload: ({ location }) => (pendingImport(location) ? false : undefined),
  loader: async ({ params: { accountBookId } }) => {
    const [
      { loadUserAccountBooks },
      { getRuntimeAppVersion },
      { getReturnFeatureFlags },
      {
        getAuthenticatedUserLocale,
        getAuthenticatedUserProfile,
        getUserSecurityUrl,
      },
      { getCurrentUserCanAccessAdmin },
    ] = await Promise.all([
      import("@/components/account-book-navigation/options"),
      import("@/server/app-version"),
      import("@/server/return-feature-flags"),
      import("@/server/user-profile"),
      import("@/server/admin-users"),
    ]);

    const [
      accountBooks,
      appVersion,
      returnFeatureFlags,
      userProfile,
      userSecurityUrl,
      userLocale,
      canAccessAdmin,
    ] = await Promise.all([
      loadUserAccountBooks(),
      getRuntimeAppVersion(),
      getReturnFeatureFlags(),
      getAuthenticatedUserProfile(),
      getUserSecurityUrl(),
      getAuthenticatedUserLocale(),
      getCurrentUserCanAccessAdmin(),
    ]);

    const [assetClasses, role, bookNames] = await Promise.all([
      getAssetClassNodes({ data: { accountBookId } }),
      getBookRole({ data: { accountBookId } }),
      getBookNames({ data: { accountBookId } }),
    ]);
    return {
      role,
      bookNames,
      assetClasses,
      accountBooks,
      appVersion,
      returnFeatureFlags,
      userProfile,
      userSecurityUrl,
      userLocale,
      canAccessAdmin,
    };
  },
  component: AccountBookLayout,
});

function AccountBookLayout() {
  const {
    role,
    bookNames,
    assetClasses,
    accountBooks,
    appVersion,
    returnFeatureFlags,
    userProfile,
    userSecurityUrl,
    userLocale,
    canAccessAdmin,
  } = Route.useLoaderData();
  const { accountBookId } = Route.useParams();
  const [categoryStatus, setCategoryStatus] = useState<CategoryLedgerStatus>();
  const { href, pathname, locationSearch, matches, ledgerReturnTarget } =
    useRouterState({
      select: (state) => ({
        href: state.location.href,
        ledgerReturnTarget: state.location.state.ledgerReturnTarget,
        pathname: state.location.pathname,
        locationSearch: state.location.search as Record<string, unknown>,
        matches: state.matches.map((match) => ({
          routeId: match.routeId,
          account: hasLedgerAccountLoaderData(match.loaderData)
            ? match.loaderData.account
            : null,
        })),
      }),
    });

  return (
    <BookRoleContext.Provider value={role} key={accountBookId}>
      <AssetClassProvider
        nodes={assetClasses}
        loadNodes={() => getAssetClassNodes({ data: { accountBookId } })}
      >
        <BookNamesProvider
          data={bookNames}
          loadNames={() => getBookNames({ data: { accountBookId } })}
        >
          <UserLocaleProvider locale={userLocale}>
            <AccountBookShell
              accountBookId={accountBookId}
              canAccessAdmin={canAccessAdmin}
              currentHref={href}
              pathname={pathname}
              activeSection={getActiveSection({
                pathname,
                accountBookId,
                matches,
              })}
              accountBooks={accountBooks}
              appVersion={appVersion}
              userProfile={userProfile}
              userSecurityUrl={userSecurityUrl}
              accountsLinkSearch={getAccountsLinkSearch({
                locationSearch,
                matches,
              })}
              categoriesLinkSearch={getCategoriesLinkSearch({
                accountBookId,
                matches,
                ledgerReturnTarget,
                categoryStatus,
              })}
              periodLinkSearch={getPeriodLinkSearch(locationSearch)}
            >
              <ReturnFeatureFlagsProvider flags={returnFeatureFlags}>
                <CategoryLedgerStatusContext.Provider value={setCategoryStatus}>
                  <Outlet />
                </CategoryLedgerStatusContext.Provider>
              </ReturnFeatureFlagsProvider>
            </AccountBookShell>
          </UserLocaleProvider>
        </BookNamesProvider>
      </AssetClassProvider>
    </BookRoleContext.Provider>
  );
}
