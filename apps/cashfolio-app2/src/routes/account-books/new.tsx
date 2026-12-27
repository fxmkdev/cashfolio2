import { useTranslation } from "react-i18next";
import { useSaveUserSettings } from "@/hooks/use-save-user-settings";
import { notifications } from "@mantine/notifications";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { IconCheck } from "@tabler/icons-react";
import { useMemo } from "react";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { UserLocaleProvider, useUserLocale } from "@/user-locale-context";
import {
  NewAccountBookPageActions,
  resolveNewAccountBookReturnTarget,
} from "./-new-account-book-page-actions";
import { NewAccountBookPageView } from "./-new-account-book-page-view";
import { useNewAccountBookForm } from "./-use-new-account-book-form";

export const Route = createFileRoute("/account-books/new")({
  validateSearch: parseNewAccountBookSearch,
  loader: async () => {
    const [
      { getUserAccountBooks },
      { getUserPreferences, getAuthenticatedUserProfile },
    ] = await Promise.all([
      import("@/server/home"),
      import("@/server/user-profile"),
    ]);

    const [accountBooks, userProfile, preferences] = await Promise.all([
      getUserAccountBooks(),
      getAuthenticatedUserProfile(),
      getUserPreferences(),
    ]);

    return { accountBooks, userProfile, preferences };
  },
  head: ({ match }) =>
    createDocumentTitleHead(match.context.i18n.t("onboarding:heading")),
  component: NewAccountBookPage,
});

export type NewAccountBookSearch = {
  returnTo?: string;
};

export function parseNewAccountBookSearch(
  search: Record<string, unknown>,
): NewAccountBookSearch {
  return typeof search.returnTo === "string" && search.returnTo.length > 0
    ? { returnTo: search.returnTo }
    : {};
}

function showAccountBookCreatedNotification(title: string, message: string) {
  notifications.show({
    color: "green",
    icon: <IconCheck size={16} />,
    title,
    message,
    withBorder: true,
  });
}

function NewAccountBookPage() {
  const { accountBooks, userProfile, preferences } = Route.useLoaderData();
  return (
    <UserLocaleProvider locale={preferences.locale}>
      <NewAccountBookPageContent
        accountBooks={accountBooks}
        userProfile={userProfile}
        preferences={preferences}
      />
    </UserLocaleProvider>
  );
}

function NewAccountBookPageContent({
  accountBooks,
  userProfile,
  preferences,
}: Pick<
  ReturnType<typeof Route.useLoaderData>,
  "accountBooks" | "userProfile" | "preferences"
>) {
  const { t } = useTranslation("onboarding");
  const saveSettings = useSaveUserSettings();
  const { returnTo } = Route.useSearch();
  const userLocale = useUserLocale();
  const navigate = useNavigate({ from: "/account-books/new" });
  const returnTarget = useMemo(
    () => resolveNewAccountBookReturnTarget({ accountBooks, returnTo }),
    [accountBooks, returnTo],
  );
  const formController = useNewAccountBookForm(async (values) => {
    const { createAccountBook } = await import("@/server/account-books");
    const created = await createAccountBook({ data: values });

    if ("code" in created) return created;
    invalidateCachedUserAccountBooks();
    showAccountBookCreatedNotification(t("createdTitle"), t("created"));
    await navigate({
      to: "/$accountBookId/accounts",
      params: { accountBookId: created.id },
      search: { tab: "BALANCE", mode: "active" },
    });
  });

  return (
    <NewAccountBookPageView
      {...formController}
      userLocale={userLocale}
      languageSettings={
        accountBooks.length === 0
          ? {
              ...preferences,
              onChange: (language) => saveSettings({ language }),
            }
          : undefined
      }
      actions={
        <NewAccountBookPageActions
          returnTarget={returnTarget}
          userProfile={userProfile}
        />
      }
    />
  );
}
