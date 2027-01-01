import { useReportLabels } from "@/hooks/use-report-labels";
import { useTranslation } from "react-i18next";
import { Card, Stack, Text, Title } from "@mantine/core";
import { GainLossSourceGrid } from "@/components/gain-loss/recorded-gain-loss";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";

export function GainLossSourceDetails({
  sources,
  referenceCurrency,
  currencyFormatter,
  onOpenTransaction,
  onOpenRecordedTransaction,
}: {
  sources: PeriodGainLossReconciliation["sources"];
  referenceCurrency: string;
  currencyFormatter: Intl.NumberFormat;
  onOpenTransaction: (transactionId: string) => void;
  onOpenRecordedTransaction: (transactionId: string) => void;
}) {
  const { t } = useTranslation("reports");

  const labels = useReportLabels();
  if (!sources) return null;
  return (
    <Stack gap="lg">
      <Text size="sm" c="dimmed">
        {t("reports:recordedHelp", {
          realised: currencyFormatter.format(
            sources.calculatedRealizedGainLoss,
          ),
          adjustments: currencyFormatter.format(sources.recordedGainLoss),
        })}
      </Text>
      {sources.attributionExplanation ? (
        <Text size="sm">
          {sources.attributionExplanation.kind === "origin"
            ? t("reports:origin", {
                assetClass: labels.classPath(
                  sources.attributionExplanation.assetClassId,
                ),
                account: labels.account(
                  sources.attributionExplanation.accountId ?? "",
                  sources.attributionExplanation.accountName,
                ),
              })
            : t("reports:noOrigin")}
        </Text>
      ) : null}
      {(
        [
          [
            t("reports:adjustments"),
            sources.recordedAdjustments,
            onOpenRecordedTransaction,
            undefined,
          ],
          [
            t("reports:residuals"),
            sources.executionResiduals,
            onOpenTransaction,
            t("reports:residualDescription"),
          ],
        ] as const
      ).map(([title, rows, openTransaction, fallbackDescription]) =>
        rows.length ? (
          <Card key={title} withBorder radius="md" p="md">
            <Stack gap="sm">
              <Title order={4}>{title}</Title>
              <GainLossSourceGrid
                rows={rows}
                referenceCurrency={referenceCurrency}
                onOpenTransaction={openTransaction}
                fallbackDescription={fallbackDescription}
              />
            </Stack>
          </Card>
        ) : null,
      )}
    </Stack>
  );
}
