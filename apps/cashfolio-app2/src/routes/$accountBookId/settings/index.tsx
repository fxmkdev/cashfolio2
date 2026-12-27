import { useTranslation } from "react-i18next";
import { formatUtcDateForLocale } from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import { Stack, Text, Title } from "@mantine/core";
import { useCanEditBook } from "@/components/book-role";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useRefreshedMutationData } from "@/hooks/use-refreshed-mutation-data";
import { loadSettingsPageData } from "./-page-loader";
import { Suspense, lazy } from "react";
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
    createDocumentTitleHead(match.context.i18n.t("navigation:settings")),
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

  const { t } = useTranslation("bookSettings");
  const locale = useUserLocale();
  if (!useCanEditBook())
    return (
      <Stack gap="xs">
        <Title order={2}>{settings.name}</Title>
        <Text>
          {t("currencyValue", { currency: settings.referenceCurrency })}
        </Text>
        <Text>
          {t("startValue", {
            date: formatUtcDateForLocale(settings.startDate, locale),
          })}
        </Text>
      </Stack>
    );
  return (
    <Suspense fallback={null}>
      <SettingsPageView
        key={accountBookId}
        accountBookId={accountBookId}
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
  );
}
