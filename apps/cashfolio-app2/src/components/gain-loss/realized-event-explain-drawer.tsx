import { useTranslation } from "react-i18next";
import {
  Alert,
  Badge,
  Card,
  Drawer,
  Group,
  SimpleGrid,
  Stack,
  Text,
} from "@mantine/core";
import type { ColDef } from "ag-grid-enterprise";
import { DataGrid } from "@/components/grid/data-grid";
import { reconciliationTargetLabel } from "@/shared/reporting/report-labels";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";
import { useUserLocale } from "@/user-locale-context";
import { formatDateLabel, formatDescription, toEventSide } from "./formatters";
import type { RealizedEventLotMatchRow, RealizedEventRow } from "./types";

export function RealizedEventExplainDrawer(args: {
  opened: boolean;
  onClose: () => void;
  selectedEvent: RealizedEventRow | null;
  reconciliation: Pick<
    PeriodGainLossReconciliation,
    "target" | "selectedPeriodLabel"
  >;
  currencyFormatter: Intl.NumberFormat;
  quantityFormatter: Intl.NumberFormat;
  realizedLotMatchColumns: ColDef<RealizedEventLotMatchRow>[];
}) {
  const { t } = useTranslation("reports");

  const userLocale = useUserLocale();

  return (
    <Drawer
      opened={args.opened}
      onClose={args.onClose}
      position="right"
      size="xl"
      title={t("reports:explainDelta")}
    >
      {args.selectedEvent ? (
        <Stack gap="md">
          <Card withBorder radius="md" p="md">
            <Stack gap="xs">
              <Group justify="space-between" align="center">
                <Text fw={600}>
                  {reconciliationTargetLabel(args.reconciliation.target, t)}
                </Text>
                <Badge
                  color={
                    toEventSide(args.selectedEvent) === "transfer"
                      ? "blue"
                      : toEventSide(args.selectedEvent) === "buy"
                        ? "green"
                        : "red"
                  }
                  variant="light"
                >
                  {toEventSide(args.selectedEvent) === "transfer"
                    ? t("reports:transfer")
                    : toEventSide(args.selectedEvent) === "buy"
                      ? t("reports:buy")
                      : t("reports:sell")}
                </Badge>
              </Group>
              <Text size="sm" c="dimmed">
                {args.reconciliation.selectedPeriodLabel}
              </Text>
              <Text size="sm">
                {t("reports:dateLabel", {
                  date: formatDateLabel(args.selectedEvent.date, userLocale),
                })}
              </Text>
            </Stack>
          </Card>

          {args.selectedEvent.pricing.source === "transferBasis" ? (
            <Alert color="blue" title={t("reports:transferBasis")}>
              {t("reports:carriedCost")}
            </Alert>
          ) : null}

          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <Card withBorder radius="md" p="md">
              <Text size="sm" c="dimmed">
                {t("reports:transaction")}
              </Text>
              <Text fw={700}>
                {formatDescription(args.selectedEvent.transactionDescription)}
              </Text>
            </Card>
            <Card withBorder radius="md" p="md">
              <Text size="sm" c="dimmed">
                {t("reports:quantity")}
              </Text>
              <Text fw={700}>
                {args.quantityFormatter.format(args.selectedEvent.quantity)}
              </Text>
            </Card>
            <Card withBorder radius="md" p="md">
              <Text size="sm" c="dimmed">
                {t("reports:effectiveAmount")}
              </Text>
              <Text fw={700}>
                {args.currencyFormatter.format(
                  args.selectedEvent.effectiveReferenceAmount,
                )}
              </Text>
            </Card>
            <Card withBorder radius="md" p="md">
              <Text size="sm" c="dimmed">
                {t("reports:executionPrice")}
              </Text>
              <Text fw={700}>
                {args.currencyFormatter.format(
                  args.selectedEvent.executionUnitPriceInReference,
                )}
              </Text>
            </Card>
            <Card withBorder radius="md" p="md">
              <Text size="sm" c="dimmed">
                {t("reports:realisedDelta")}
              </Text>
              <Text fw={700}>
                {args.currencyFormatter.format(
                  args.selectedEvent.realizedGainLossDelta,
                )}
              </Text>
            </Card>
          </SimpleGrid>

          <Card withBorder radius="md" p="md">
            <Stack gap="sm">
              <Text fw={600}>{t("reports:matches")}</Text>
              {args.selectedEvent.lotMatches.length === 0 ? (
                <Alert
                  color="yellow"
                  variant="light"
                  title={t("reports:noMatches")}
                >
                  {t("reports:noMatchesHelp")}
                </Alert>
              ) : (
                <div style={{ height: 280 }}>
                  <DataGrid
                    rowData={args.selectedEvent.lotMatches}
                    columnDefs={args.realizedLotMatchColumns}
                    defaultColDef={{
                      sortable: false,
                      suppressHeaderMenuButton: true,
                    }}
                  />
                </div>
              )}
            </Stack>
          </Card>
        </Stack>
      ) : null}
    </Drawer>
  );
}
