import { Button, Text } from "@mantine/core";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PageShell } from "@/components/layout/page-shell";
import { RouteErrorPage } from "@/components/navigation/route-error-page";

declare module "@tanstack/react-router" {
  interface HistoryState {
    confirmedImportTransactionId?: string;
  }
}

export function ConfirmedImport({
  retry,
  refreshing,
}: {
  retry?: () => void;
  refreshing: boolean;
}) {
  const { t } = useTranslation("statement");
  return (
    <PageShell>
      <Text role="status">{t("notifications:imported")}</Text>
      {retry && (
        <>
          <Text role="alert">{t("refreshAfterImport")}</Text>
          <Button loading={refreshing} onClick={retry}>
            {t("refreshLedger")}
          </Button>
        </>
      )}
    </PageShell>
  );
}

// A destination loader can fail after the confirmed import view unmounts.
// Only the navigation to the receipt's transaction gets this recovery UI.
// The ledger clears transactionId when it consumes the scroll target.
export function LedgerLoadError() {
  const router = useRouter();
  const { confirmed, refreshing } = useRouterState({
    select: ({ location, isLoading }) => ({
      confirmed:
        !!location.state.confirmedImportTransactionId &&
        location.state.confirmedImportTransactionId ===
          location.search.transactionId,
      refreshing: isLoading,
    }),
  });
  if (!confirmed) return <RouteErrorPage />;
  return (
    <ConfirmedImport
      refreshing={refreshing}
      retry={() => void router.invalidate({ sync: true })}
    />
  );
}
