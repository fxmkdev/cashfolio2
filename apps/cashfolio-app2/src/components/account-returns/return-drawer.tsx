import { useReportLabels } from "@/hooks/use-report-labels";
import { useTranslation } from "react-i18next";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import { loadCompleteReturnWork } from "@/shared/accounts/load-return-work";
import { Alert, Button, Drawer, Loader } from "@mantine/core";
import { useCallback } from "react";
import { getAccountReturnDetails } from "@/server/account-returns";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import type {
  AccountReturnScope,
  AccountReturnTarget,
} from "@/shared/accounts/account-returns";
import { ReturnCalculation } from "./return-calculation";

export function AccountReturnDrawer(
  args: AccountReturnScope & {
    target?: AccountReturnTarget;
    period?: string;
    refreshKey: unknown;
    onClose: () => void;
    onOpenTransaction?: (id: string, date: string) => void;
  },
) {
  const { t } = useTranslation("reports");

  const labels = useReportLabels();
  const { accountBookId, grouping, accountState, target, period } = args;
  const load = useCallback(
    (signal: AbortSignal) => {
      if (!target) throw new Error("Choose an account or group.");
      return loadCompleteReturnWork(
        (continuation, batchSize) =>
          getAccountReturnDetails({
            signal,
            fetch: fetchWithResourceErrors,
            data: {
              accountBookId,
              continuation,
              batchSize,
              grouping,
              accountState,
              target,
              period,
              includeDetails: true,
            },
          }),
        signal,
      );
    },
    [accountBookId, grouping, accountState, target, period],
  );
  const request = useGainLossRequest({
    enabled: !!target,
    scopeKey: `${accountBookId}:${grouping}:${accountState}:${JSON.stringify(target)}:${period ?? "today"}`,
    refreshKey: args.refreshKey,
    load,
    errorMessage: t("reports:returnFailed"),
  });
  return (
    <Drawer
      opened={!!target}
      onClose={args.onClose}
      position="right"
      size="90%"
      title={t("reports:returnCalculation")}
    >
      {request.loading ? (
        <Loader aria-label={t("reports:loadingCalculation")} />
      ) : null}
      {request.error ? (
        <Alert color="red" title={t("reports:returnUnavailable")}>
          {request.error}
          <Button onClick={request.retry}>{t("reports:retry")}</Button>
        </Alert>
      ) : null}
      {request.data ? (
        <ReturnCalculation
          data={{
            ...request.data,
            name:
              target?.kind === "total"
                ? t("reports:total")
                : target?.kind === "group"
                  ? labels.returnGroup(target.id, request.data.name)
                  : target?.kind === "account"
                    ? labels.account(target.id, request.data.name)
                    : request.data.name,
          }}
          onOpenTransaction={
            args.onOpenTransaction
              ? (id, date) => {
                  args.onClose();
                  args.onOpenTransaction!(id, date);
                }
              : undefined
          }
        />
      ) : null}
    </Drawer>
  );
}
