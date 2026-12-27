import { useReportLabels } from "@/hooks/use-report-labels";
import { useTranslation } from "react-i18next";
import { Button, Card, Stack, Table, Text, Title } from "@mantine/core";
import { formatLocalDate } from "@/shared/date";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";

export function GainLossSourceDetails({
  sources,
  currencyFormatter,
  onOpenTransaction,
  onOpenRecordedTransaction,
}: {
  sources: PeriodGainLossReconciliation["sources"];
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
                assetClass: labels.className(
                  sources.attributionExplanation.assetClassId,
                ),
                account: sources.attributionExplanation.accountName,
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
          ],
          [
            t("reports:residuals"),
            sources.executionResiduals,
            onOpenTransaction,
          ],
        ] as const
      ).map(([title, rows, openTransaction]) =>
        rows.length ? (
          <Card key={title} withBorder radius="md" p="md">
            <Stack gap="sm">
              <Title order={4}>{title}</Title>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{t("reports:date")}</Table.Th>
                    <Table.Th>{t("reports:description")}</Table.Th>
                    <Table.Th>{t("reports:amount")}</Table.Th>
                    <Table.Th>{t("reports:transaction")}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {rows.map((row) => (
                    <Table.Tr key={row.id}>
                      <Table.Td>{formatLocalDate(new Date(row.date))}</Table.Td>
                      <Table.Td>{row.description ?? "—"}</Table.Td>
                      <Table.Td>
                        {currencyFormatter.format(row.amount)}
                      </Table.Td>
                      <Table.Td>
                        <Button
                          variant="subtle"
                          size="xs"
                          onClick={() => openTransaction(row.transactionId)}
                        >
                          {t("reports:openTransaction")}
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Stack>
          </Card>
        ) : null,
      )}
    </Stack>
  );
}
