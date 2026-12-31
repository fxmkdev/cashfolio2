import { reportDates } from "../../-display";
import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import { GainLossSourceDetails } from "./-source-details";
import { Alert, Card, Group, Stack, Text, Title } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import {
  DataGrid,
  unsortableColumnDefaults,
} from "@/components/grid/data-grid";
import { PageBreadcrumbs } from "@/components/navigation/page-breadcrumbs";
import { PageShell } from "@/components/layout/page-shell";
import { TopPageHeader } from "@/components/layout/top-page-header";
import { PeriodFilterAction } from "@/components/period-filter/period-filter-action";
import type { PeriodGainLossReconciliation } from "@/shared/reporting/gain-loss-reconciliation";
import { DEFAULT_PERIOD_VALUE } from "@/shared/reporting/period";
import { useReportPeriodFilterActionProps } from "../../-selector/-period-filter-action-props";
import {
  buildRealizedColumns,
  buildRealizedLotMatchColumns,
  buildOpenLotColumns,
  diagnosticColumns,
} from "./-page-view-columns";
import { buildCurrencyFormatter } from "./-page-view-formatters";
import type { RealizedEventRow } from "./-page-view-types";
import { RealizedEventExplainDrawer } from "./-realized-event-explain-drawer";
import { ReconciliationStatCards } from "./-reconciliation-stat-cards";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
  getUnitDisplayDecimals,
} from "@/shared/units/unit-format";
import { getGainLossReconciliationPageTitle } from "./-page-title";
import { useUserLocale } from "@/user-locale-context";

type GainLossReconciliationPageViewProps = {
  accountBookId: string;
  reportPeriodLabel: string;
  reportPeriodValue: string;
  selectedPeriodValue: string;
  reconciliation: PeriodGainLossReconciliation | null;
  onPeriodChange: (nextPeriodValue: string) => void;
  onOpenEventTransaction: (transactionId: string) => void;
  onOpenRecordedTransaction: (transactionId: string) => void;
};

type LoadedGainLossReconciliationPageViewProps = Omit<
  GainLossReconciliationPageViewProps,
  "reconciliation"
> & {
  heading: string;
  reconciliation: PeriodGainLossReconciliation;
};

function GainLossPageBreadcrumbs({
  accountBookId,
  reportPeriodLabel,
  reportPeriodValue,
  heading,
}: {
  accountBookId: string;
  reportPeriodLabel: string;
  reportPeriodValue: string;
  heading: string;
}) {
  return (
    <PageBreadcrumbs
      items={[
        {
          label: reportPeriodLabel,
          to: "/$accountBookId/report",
          params: { accountBookId },
          search: {
            period:
              reportPeriodValue === DEFAULT_PERIOD_VALUE
                ? undefined
                : reportPeriodValue,
          },
        },
        { label: heading },
      ]}
    />
  );
}

export function GainLossReconciliationPageView({
  accountBookId,
  reportPeriodLabel,
  reportPeriodValue,
  selectedPeriodValue,
  reconciliation,
  onPeriodChange,
  onOpenEventTransaction,
  onOpenRecordedTransaction,
}: GainLossReconciliationPageViewProps) {
  const { t } = useTranslation("reports");

  const heading = getGainLossReconciliationPageTitle(
    reconciliation,
    t,
    useBookNames(),
  );
  if (!reconciliation) {
    return (
      <PageShell>
        <TopPageHeader
          heading={
            <GainLossPageBreadcrumbs
              accountBookId={accountBookId}
              reportPeriodLabel={reportPeriodLabel}
              reportPeriodValue={reportPeriodValue}
              heading={heading}
            />
          }
        />
        <Alert
          color="yellow"
          variant="light"
          title={t("reports:noReconciliationData")}
        >
          {t("reports:noReconciliation")}
        </Alert>
      </PageShell>
    );
  }

  return (
    <LoadedGainLossReconciliationPageView
      accountBookId={accountBookId}
      reportPeriodLabel={reportPeriodLabel}
      reportPeriodValue={reportPeriodValue}
      selectedPeriodValue={selectedPeriodValue}
      reconciliation={reconciliation}
      heading={heading}
      onPeriodChange={onPeriodChange}
      onOpenEventTransaction={onOpenEventTransaction}
      onOpenRecordedTransaction={onOpenRecordedTransaction}
    />
  );
}

function LoadedGainLossReconciliationPageView({
  accountBookId,
  reportPeriodLabel,
  reportPeriodValue,
  selectedPeriodValue,
  reconciliation,
  heading,
  onPeriodChange,
  onOpenEventTransaction,
  onOpenRecordedTransaction,
}: LoadedGainLossReconciliationPageViewProps) {
  const { t } = useTranslation("reports");

  const userLocale = useUserLocale();
  const { from, to } = reportDates(
    reconciliation.periodDateRange,
    reconciliation.periodBounds.minBookingDate,
  );
  const totalsPeriod = reconciliation.multiYear
    ? reportPeriodLabel
    : reconciliation.selectedGranularity !== "month" && from <= to
      ? new Intl.DateTimeFormat(userLocale, {
          dateStyle: "medium",
          timeZone: "UTC",
        }).formatRange(from, to)
      : undefined;
  const periodFilter = useReportPeriodFilterActionProps({
    overview: { ...reconciliation, ...reconciliation.periodBounds },
    onPeriodChange,
  });
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const currencyFormatter = buildCurrencyFormatter(
    reconciliation.referenceCurrency,
    userLocale,
  );
  const referenceCurrencyDisplayDecimals = getCurrencyDecimals(
    reconciliation.referenceCurrency,
  );
  const unitPriceDisplayDecimals = Math.max(
    2,
    referenceCurrencyDisplayDecimals,
  );
  const quantityDisplayDecimals = getUnitDisplayDecimals({
    unit: reconciliation.target.unit,
    currency: reconciliation.target.currency,
    cryptocurrency: reconciliation.target.cryptocurrency,
  });
  const quantityFormatter = useMemo(
    () =>
      createDisplayNumberFormatter({
        locale: userLocale,
        decimals: quantityDisplayDecimals,
      }),
    [quantityDisplayDecimals, userLocale],
  );
  const { realizedColumns, realizedLotMatchColumns, openLotColumns } =
    useMemo(() => {
      const decimals = {
        quantityDisplayDecimals,
        referenceCurrencyDisplayDecimals,
        unitPriceDisplayDecimals,
      };
      return {
        realizedColumns: buildRealizedColumns(
          {
            ...decimals,
            isVirtualTarget: reconciliation.target.isVirtual,
            onOpenEventTransaction,
          },
          t,
        ),
        realizedLotMatchColumns: buildRealizedLotMatchColumns(decimals, t),
        openLotColumns: buildOpenLotColumns(decimals, t),
      };
    }, [
      t,
      onOpenEventTransaction,
      quantityDisplayDecimals,
      reconciliation.target.isVirtual,
      referenceCurrencyDisplayDecimals,
      unitPriceDisplayDecimals,
    ]);

  const selectedEvent = useMemo<RealizedEventRow | null>(
    () =>
      selectedEventId
        ? (reconciliation.realizedEvents.find(
            (event) => event.id === selectedEventId,
          ) ?? null)
        : null,
    [reconciliation.realizedEvents, selectedEventId],
  );

  const header = (
    <TopPageHeader
      heading={
        <GainLossPageBreadcrumbs
          accountBookId={accountBookId}
          reportPeriodLabel={reportPeriodLabel}
          reportPeriodValue={reportPeriodValue}
          heading={heading}
        />
      }
      actions={<PeriodFilterAction {...periodFilter} />}
    />
  );
  if (from > to) {
    return (
      <PageShell>
        {header}
        <Text c="dimmed">{t("calendar:noCompletedDays")}</Text>
      </PageShell>
    );
  }
  return (
    <PageShell>
      {header}
      <Stack gap="lg">
        {totalsPeriod && (
          <Title order={3}>
            {t("reports:periodTotals", { period: totalsPeriod })}
          </Title>
        )}
        <ReconciliationStatCards
          summary={reconciliation.summary}
          currencyFormatter={currencyFormatter}
        />

        <GainLossSourceDetails
          sources={reconciliation.sources}
          referenceCurrency={reconciliation.referenceCurrency}
          currencyFormatter={currencyFormatter}
          onOpenTransaction={onOpenEventTransaction}
          onOpenRecordedTransaction={onOpenRecordedTransaction}
        />

        <Card withBorder radius="md" p="md">
          <Stack gap="sm">
            <Group justify="space-between" align="center">
              <Title order={4}>{t("reports:events")}</Title>
              <Text size="sm" c="dimmed">
                {t("reports:eventCount", {
                  count: reconciliation.realizedEvents.length,
                })}
              </Text>
            </Group>
            <Text size="xs" c="dimmed">
              {t("reports:explainEvent")}
            </Text>
            <div style={{ height: 360 }}>
              <DataGrid
                rowData={reconciliation.realizedEvents}
                columnDefs={realizedColumns}
                defaultColDef={unsortableColumnDefaults}
                onRowDoubleClicked={(event) => {
                  if (!event.data) {
                    return;
                  }
                  setSelectedEventId(event.data.id);
                }}
              />
            </div>
          </Stack>
        </Card>

        <Card withBorder radius="md" p="md">
          <Stack gap="sm">
            <Group justify="space-between" align="center">
              <Title order={4}>{t("reports:openLots")}</Title>
              <Text size="sm" c="dimmed">
                {t("reports:lotCount", {
                  count: reconciliation.unrealizedOpenLots.length,
                })}
              </Text>
            </Group>
            <div style={{ height: 320 }}>
              <DataGrid
                rowData={reconciliation.unrealizedOpenLots}
                columnDefs={openLotColumns}
                defaultColDef={unsortableColumnDefaults}
              />
            </div>
          </Stack>
        </Card>

        {reconciliation.diagnostics.skippedCount > 0 ? (
          <Card withBorder radius="md" p="md">
            <Stack gap="sm">
              <Alert
                variant="light"
                color="yellow"
                icon={<IconAlertTriangle size={16} />}
                title={t("reports:partialData")}
              >
                {t("reports:skippedRates", {
                  count: reconciliation.diagnostics.skippedCount,
                })}
              </Alert>
              <div style={{ height: 260 }}>
                <DataGrid
                  rowData={reconciliation.diagnostics.items}
                  columnDefs={diagnosticColumns(t)}
                  defaultColDef={unsortableColumnDefaults}
                />
              </div>
            </Stack>
          </Card>
        ) : null}
      </Stack>

      <RealizedEventExplainDrawer
        opened={selectedEvent != null}
        onClose={() => {
          setSelectedEventId(null);
        }}
        selectedEvent={selectedEvent}
        reconciliation={reconciliation}
        currencyFormatter={currencyFormatter}
        quantityFormatter={quantityFormatter}
        realizedLotMatchColumns={realizedLotMatchColumns}
      />

      {selectedPeriodValue !== reconciliation.selectedPeriodValue ? (
        <Text c="dimmed" mt="sm" size="xs">
          {t("reports:nearest")}
        </Text>
      ) : null}
    </PageShell>
  );
}
