import { useTranslation } from "react-i18next";
import { formatUtcDateForLocale } from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import { Stack, Text } from "@mantine/core";
import { SettingsLayout } from "./-settings-layout";
import { MembersSection } from "./-members-section";
import { SettingsActions } from "./-settings-actions";
import { useCanEditBook } from "@/components/book-role";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useRefreshedMutationData } from "@/hooks/use-refreshed-mutation-data";
import { loadSettingsPageData } from "./-page-loader";
import { Suspense, lazy, useState } from "react";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";

const SettingsPageView = lazy(async () => {
  const module = await import("./-page-view");
  return { default: module.SettingsPageView };
});

export const Route = createFileRoute("/$accountBookId/settings/")({
  loader: async ({ params: { accountBookId } }) => {
    const { loadSettingsPageData } = await import("./-page-loader");
    return loadSettingsPageData({ accountBookId });
  },
  head: ({ match }) =>
    createDocumentTitleHead(match.context.i18n.t("assetClasses:bookSettings")),
  component: SettingsPage,
});

function SettingsPage() {
  const sourceSettings = Route.useLoaderData();
  const { accountBookId } = Route.useParams();
  const { data: settings, refresh: onRefreshConstraints } =
    useRefreshedMutationData(sourceSettings, () =>
      loadSettingsPageData({ accountBookId }),
    );
  const router = useRouter();
  const [membersRevision, setMembersRevision] = useState(0);

  const { t } = useTranslation("bookSettings");
  const locale = useUserLocale();
  const canEdit = useCanEditBook();
  return (
    <SettingsLayout
      key={accountBookId}
      general={
        !canEdit ? (
          <Stack gap="xs">
            <Text fw={600}>{settings.name}</Text>
            <Text>
              {t("currencyValue", { currency: settings.referenceCurrency })}
            </Text>
            <Text>
              {t("startValue", {
                date: formatUtcDateForLocale(settings.startDate, locale),
              })}
            </Text>
          </Stack>
        ) : (
          <Suspense fallback={null}>
            <SettingsPageView
              settings={settings}
              onRefreshConstraints={onRefreshConstraints}
              onSubmit={async (values) => {
                const { updateAccountBookSettings } =
                  await import("@/server/account-books");

                await updateAccountBookSettings({
                  data: {
                    accountBookId,
                    name: values.name,
                    referenceCurrency: values.referenceCurrency,
                    startDate: values.startDate,
                  },
                });

                invalidateCachedUserAccountBooks();
                await router.invalidate();
              }}
            />
          </Suspense>
        )
      }
    >
      <MembersSection
        key={membersRevision}
        accountBookId={accountBookId}
        onViewerRemoved={onRefreshConstraints}
      />
      {canEdit && (
        <SettingsActions
          viewerCount={settings.viewerCount}
          accountBookName={settings.name}
          onRefreshConstraints={async () => {
            await onRefreshConstraints();
            // A viewer may have joined while the confirmation was open.
            setMembersRevision((revision) => revision + 1);
          }}
          onDelete={async ({ confirmationName }) => {
            const { deleteAccountBook } =
              await import("@/server/account-books");
            await deleteAccountBook({
              data: {
                accountBookId,
                confirmationName,
                viewerCount: settings.viewerCount,
              },
            });
            invalidateCachedUserAccountBooks();
            await router.navigate({ to: "/", ignoreBlocker: true });
          }}
        />
      )}
    </SettingsLayout>
  );
}
