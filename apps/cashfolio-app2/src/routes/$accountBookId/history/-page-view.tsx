import { useReportLabels } from "@/hooks/use-report-labels";
import { useTranslation } from "react-i18next";
import {
  getHistoryMetricLabel,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  Card,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { useMemo, type ReactNode } from "react";
import type { HistoryDisplayData } from "./-history-loading";
import { TopPageHeader } from "@/components/layout/top-page-header";
import { PageShell } from "@/components/layout/page-shell";
import {
  isHistoryPeriodMode,
  type HistoryPeriodMode,
  type HistoryViewSelection,
} from "./-page-types";
import { isHistoryScopedMetric } from "@/shared/reporting/history-scope";
import { HistoryViewSelect } from "./-view-select";
import {
  resolveHistoryAccountDrillTarget,
  type HistoryAccountDrillTarget,
} from "./-account-drilldown";
import { HistoryChart } from "./-chart";
import { useHistoryChartModel } from "./-use-chart-model";
import classes from "./-page-view.module.css";

export type HistoryPageViewProps = {
  accountBookId: string;
  selectedMode: HistoryPeriodMode;
  selectedMetric: HistoryMetric;
  isViewPending: boolean;
  history: HistoryDisplayData;
  isHistoryComplete?: boolean;
  isBackfilling?: boolean;
  loadError?: ReactNode;
  onAccountPeriodDoubleClick: (
    target: HistoryAccountDrillTarget,
    periodValue: string,
  ) => void;
  onModeChange: (mode: HistoryPeriodMode) => void;
  onViewChange: (selection: HistoryViewSelection) => void;
};

export function HistoryPageView({
  accountBookId,
  selectedMode,
  selectedMetric,
  isViewPending,
  isHistoryComplete = true,
  isBackfilling = false,
  history: source,
  loadError,
  onAccountPeriodDoubleClick,
  onModeChange,
  onViewChange,
}: HistoryPageViewProps) {
  const { t } = useTranslation("reports");

  const labels = useReportLabels();
  const history = useMemo(
    () => ({
      ...source,
      openingBalancePoint: source.openingBalancePoint
        ? { ...source.openingBalancePoint, label: t("reports:openingBalance") }
        : null,
      scopeOptions: {
        ...source.scopeOptions,
        income: labels.history(source.scopeOptions.income),
        expenses: labels.history(source.scopeOptions.expenses),
        gainsLosses: labels.history(source.scopeOptions.gainsLosses),
        cashFlow: labels.history(source.scopeOptions.cashFlow),
        netWorth: labels.history(source.scopeOptions.netWorth),
      },
    }),
    [source, t, labels],
  );
  const activeReferenceCurrency = history.referenceCurrency;
  const selectedMetricSeriesLabel = useMemo(() => {
    if (!isHistoryScopedMetric(selectedMetric)) {
      return undefined;
    }

    const selectedScope = history.scopeSelection[selectedMetric];
    if (selectedScope === "total") {
      return undefined;
    }

    const option = history.scopeOptions[selectedMetric].find(
      (option) => option.value === selectedScope,
    );
    if (selectedMetric === "gainsLosses" && option) {
      return [
        option.grouping === "accountStructure"
          ? t("reports:structureGroup")
          : t("reports:classGroup"),
        option.label,
      ].join(" / ");
    }
    return selectedMetric === "netWorth"
      ? (option?.treeLabel ?? option?.label)
      : option?.label;
  }, [t, selectedMetric, history.scopeOptions, history.scopeSelection]);
  const shouldShowCashFlowEmptyState =
    selectedMetric === "cashFlow" && history.hasCashAccounts === false;
  const drillTarget = useMemo(
    () =>
      resolveHistoryAccountDrillTarget({
        metric: selectedMetric,
        scope: isHistoryScopedMetric(selectedMetric)
          ? history.scopeSelection[selectedMetric]
          : undefined,
        options: isHistoryScopedMetric(selectedMetric)
          ? history.scopeOptions[selectedMetric]
          : [],
      }),
    [selectedMetric, history.scopeSelection, history.scopeOptions],
  );
  const { chartRef, chartOptions, chartData } = useHistoryChartModel({
    accountBookId,
    selectedMode,
    selectedMetric,
    history,
    isHistoryComplete,
    selectedMetricSeriesLabel,
    drillTarget,
    onAccountPeriodDoubleClick,
  });
  return (
    <PageShell className={classes.page}>
      <TopPageHeader
        heading={<Title order={2}>{t("reports:history")}</Title>}
        actions={
          <SegmentedControl
            disabled={isViewPending}
            value={selectedMode}
            aria-label={t("reports:historyPeriod")}
            data={[
              { label: t("reports:monthly"), value: "month" },
              { label: t("reports:yearly"), value: "year" },
            ]}
            onChange={(nextMode) => {
              if (isHistoryPeriodMode(nextMode)) {
                onModeChange(nextMode);
              }
            }}
          />
        }
      />

      <Card withBorder radius="md" p="lg" className={classes.chartCard}>
        {loadError}
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="sm">
          <Stack gap={4}>
            <Text fw={600}>
              {t("reports:byPeriod", {
                metric:
                  (selectedMetric === "netWorth"
                    ? selectedMetricSeriesLabel
                    : undefined) ?? getHistoryMetricLabel(selectedMetric, t),
              })}
            </Text>
            <Text c="dimmed" size="sm">
              {t("reports:amounts", { currency: activeReferenceCurrency })}
            </Text>
          </Stack>
          <div className={classes.metricControls}>
            <HistoryViewSelect
              disabled={isViewPending}
              selectedMetric={selectedMetric}
              scopeSelection={history.scopeSelection}
              scopeOptions={history.scopeOptions}
              onViewChange={onViewChange}
            />
          </div>
        </Group>

        {isBackfilling && (
          <Text c="dimmed" size="sm" role="status">
            {t("reports:earlierHistory")}
          </Text>
        )}

        {drillTarget &&
          !shouldShowCashFlowEmptyState &&
          chartData.length > 0 && (
            <Text c="dimmed" size="sm" mt="sm">
              {drillTarget.kind === "reconciliation"
                ? t("reports:openReconciliation")
                : t("reports:openPeriod")}
            </Text>
          )}

        {shouldShowCashFlowEmptyState ? (
          <div className={classes.emptyState}>
            <Text c="dimmed" ta="center">
              {t("reports:noCashAccounts")}
            </Text>
          </div>
        ) : chartData.length === 0 ? (
          <Text c="dimmed" mt="md">
            {t("reports:noPeriods")}
          </Text>
        ) : (
          <div className={classes.chartContainer}>
            <HistoryChart chartRef={chartRef} chartOptions={chartOptions} />
          </div>
        )}
      </Card>
    </PageShell>
  );
}
