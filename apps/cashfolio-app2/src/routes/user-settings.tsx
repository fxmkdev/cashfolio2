import { useSaveUserSettings } from "@/hooks/use-save-user-settings";
import { createFileRoute } from "@tanstack/react-router";
import { Suspense, lazy, useMemo } from "react";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { UserLocaleProvider } from "@/user-locale-context";
import {
  parseUserSettingsSearch,
  resolveUserSettingsReturnTarget,
} from "./-user-settings/-return-target";

const UserSettingsPageView = lazy(async () => {
  const module = await import("./-user-settings/-page-view");
  return { default: module.UserSettingsPageView };
});

export const Route = createFileRoute("/user-settings")({
  validateSearch: parseUserSettingsSearch,
  loader: async () => {
    const [{ getUserAccountBooks }, { loadUserSettingsPageData }] =
      await Promise.all([
        import("@/server/home"),
        import("./-user-settings/-page-loader"),
      ]);

    const [accountBooks, settings] = await Promise.all([
      getUserAccountBooks(),
      loadUserSettingsPageData(),
    ]);

    return {
      accountBooks,
      settings,
    };
  },
  head: ({ match }) =>
    createDocumentTitleHead(match.context.i18n.t("userSettings:heading")),
  component: UserSettingsPage,
});

function UserSettingsPage() {
  const { accountBooks, settings } = Route.useLoaderData();
  const { returnTo } = Route.useSearch();
  const saveSettings = useSaveUserSettings();
  const returnTarget = useMemo(
    () => resolveUserSettingsReturnTarget({ accountBooks, returnTo }),
    [accountBooks, returnTo],
  );

  return (
    <UserLocaleProvider locale={settings.locale}>
      <Suspense fallback={null}>
        <UserSettingsPageView
          returnTarget={returnTarget}
          settings={settings}
          onSubmit={saveSettings}
        />
      </Suspense>
    </UserLocaleProvider>
  );
}
