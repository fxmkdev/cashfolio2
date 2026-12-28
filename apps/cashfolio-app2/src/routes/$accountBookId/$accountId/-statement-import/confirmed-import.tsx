import { Button, Text } from "@mantine/core";
import { useEffect } from "react";
import {
  useRouter,
  useRouterState,
  type ParsedLocation,
} from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { PageShell } from "@/components/layout/page-shell";
import { RouteErrorPage } from "@/components/navigation/route-error-page";

declare module "@tanstack/react-router" {
  interface HistoryState {
    pendingStatementImport?: {
      accountBookId: string;
      accountId: string;
      period?: string;
      transactionId: string;
    };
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

// Only the destination entry of this import owns recovery. The transactionId
// search parameter is a separate, consumable scroll target.
export function pendingImport(location: ParsedLocation<{ period?: string }>) {
  const receipt = location.state.pendingStatementImport;
  if (
    !receipt ||
    location.pathname !== `/${receipt.accountBookId}/${receipt.accountId}` ||
    location.search.period !== receipt.period
  )
    return;
  return receipt.transactionId;
}

// A same-period loader may publish old rows while refreshing. Don't mount the
// ledger or let its grid consume the scroll target until the new read succeeds.
export function ImportArrival({ loadedId }: { loadedId?: string }) {
  const router = useRouter();
  useEffect(() => {
    if (loadedId)
      void router.navigate({
        to: ".",
        replace: true,
        search: (prev) => ({ ...prev, transactionId: loadedId }),
        state: (prev) => ({ ...prev, pendingStatementImport: undefined }),
      });
  }, [loadedId, router]);
  return <ConfirmedImport refreshing />;
}

export function LedgerLoadError() {
  const router = useRouter();
  const { confirmed, refreshing } = useRouterState({
    select: ({ location, isLoading }) => ({
      confirmed: !!pendingImport(location),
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
