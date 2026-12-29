import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Flex,
  Group,
  SegmentedControl,
  Text,
  Tooltip,
} from "@mantine/core";
import { formatRollingPeriodLabel } from "@/shared/reporting/period";
import { useUserLocale } from "@/user-locale-context";
import type { useBreakdownAverages } from "./-use-breakdown-averages";
import type { ReactNode } from "react";
import type { PeriodBreakdownChartOptions } from "./-breakdown-chart-options";
import { BreakdownTable } from "./-breakdown-table";
import type { UnvaluedRow } from "./-breakdown-table-rows";
import {
  ChartTypeSegmentedControl,
  BREAKDOWN_CHART_TYPE_OPTIONS,
} from "../-selector/-chart-type-segmented-control";
import type {
  BreakdownBreadcrumb,
  BreakdownHierarchyNode,
} from "./-breakdown-drill";
import type { BreakdownChartType, BreakdownType } from "./-breakdown-types";
import { DrilldownCardShell } from "./-drilldown-card-shell";

type PeriodBreakdownCardProps = {
  averages: ReturnType<typeof useBreakdownAverages>;
  selectedBreakdown: BreakdownType;
  selectedChartType: BreakdownChartType;
  tableExpandedGroupsStorageKey?: string;
  breakdownTitle: string;
  breakdownSubtitle: string;
  breadcrumbs: BreakdownBreadcrumb[];
  clampedPath: string[];
  hasBreakdownAmountDiscrepancy: boolean;
  hasBreakdown: boolean;
  displayDecimals: number;
  emptyBreakdownMessage: string;
  breakdownHierarchy: BreakdownHierarchyNode[];
  tableTotal?: number;
  unvaluedRows?: UnvaluedRow[];
  chartOptions: PeriodBreakdownChartOptions;
  onSelectedBreakdownChange: (value: BreakdownType) => void;
  onSelectedChartTypeChange: (value: BreakdownChartType) => void;
  onDrillPathChange: (nextPath: string[]) => void;
  onBreakdownAccountDoubleClick: (accountId: string) => void;
  onChartContainerDoubleClick?: (() => void) | null;
  footer?: ReactNode;
};

function isBreakdownType(value: string): value is BreakdownType {
  return value === "expense" || value === "income" || value === "cashFlow";
}

export function PeriodBreakdownCard({
  averages,
  selectedBreakdown,
  selectedChartType,
  tableExpandedGroupsStorageKey,
  breakdownTitle,
  breakdownSubtitle,
  breadcrumbs,
  clampedPath,
  hasBreakdownAmountDiscrepancy,
  hasBreakdown,
  displayDecimals,
  emptyBreakdownMessage,
  breakdownHierarchy,
  tableTotal,
  unvaluedRows,
  chartOptions,
  onSelectedBreakdownChange,
  onSelectedChartTypeChange,
  onDrillPathChange,
  onBreakdownAccountDoubleClick,
  onChartContainerDoubleClick,
  footer,
}: PeriodBreakdownCardProps) {
  const { t } = useTranslation(["reports", "calendar"]);
  const locale = useUserLocale();

  const isTableView = selectedChartType === "table";
  const windowData = averages?.data?.averages;
  const categoryAverages =
    selectedBreakdown === "cashFlow"
      ? undefined
      : windowData?.[selectedBreakdown];
  const hasTableBreakdown =
    breakdownHierarchy.length > 0 ||
    !!unvaluedRows?.length ||
    !!categoryAverages?.rows.length;
  const averageTooltip = windowData
    ? t("reports:averageRange", {
        range: formatRollingPeriodLabel(
          new Date(windowData.from),
          new Date(windowData.to),
          locale,
        ),
        count: windowData.count,
      })
    : averages?.data
      ? t("calendar:noClosedMonths")
      : undefined;

  const controls = (
    <Flex gap="md" wrap="wrap" justify="flex-end">
      <ChartTypeSegmentedControl
        ariaLabel={t("reports:breakdownChart")}
        value={selectedChartType}
        options={BREAKDOWN_CHART_TYPE_OPTIONS}
        onChange={onSelectedChartTypeChange}
      />
      <SegmentedControl
        size="sm"
        aria-label={t("reports:breakdownType")}
        value={selectedBreakdown}
        onChange={(value) => {
          if (isBreakdownType(value)) {
            onSelectedBreakdownChange(value);
          }
        }}
        data={[
          { label: t("reports:expenses"), value: "expense" },
          { label: t("reports:income"), value: "income" },
          { label: t("reports:cashFlow"), value: "cashFlow" },
        ]}
      />
    </Flex>
  );

  return (
    <DrilldownCardShell
      title={breakdownTitle}
      subtitle={breakdownSubtitle}
      breadcrumbs={breadcrumbs}
      clampedPath={clampedPath}
      hasAmountDiscrepancy={hasBreakdownAmountDiscrepancy}
      hasData={isTableView ? hasTableBreakdown : hasBreakdown}
      emptyMessage={
        averages?.loading ? t("reports:loadingAverages") : emptyBreakdownMessage
      }
      displayMode={isTableView ? "table" : "chart"}
      chartOptions={chartOptions}
      tableContent={
        isTableView ? (
          <BreakdownTable
            totalAmount={tableTotal}
            unvaluedRows={unvaluedRows}
            averages={categoryAverages}
            averageTooltip={averageTooltip}
            hierarchy={breakdownHierarchy}
            valueHeaderName={t("reports:amount")}
            displayDecimals={displayDecimals}
            onAccountDoubleClick={onBreakdownAccountDoubleClick}
            expandedGroupsStorageKey={tableExpandedGroupsStorageKey}
          />
        ) : null
      }
      chartContainerTestId="period-breakdown-chart"
      tableContainerTestId="period-breakdown-table"
      onDrillPathChange={onDrillPathChange}
      onChartContainerDoubleClick={onChartContainerDoubleClick}
      showDrillControls={!isTableView}
      chartKey={
        averageTooltip &&
        chartOptions.series?.some(
          (series) => series.type === "bar" && series.errorBar,
        ) && (
          <Tooltip label={averageTooltip}>
            <Group gap={6} ml="xs" wrap="nowrap">
              <Box w={3} h={20} bg="currentColor" aria-hidden />
              <Text size="sm">{t("reports:averageColumn")}</Text>
            </Group>
          </Tooltip>
        )
      }
      drillHint={t("reports:drillHelp")}
      headerControls={controls}
      footer={
        <>
          {averages && (
            <AverageStatus
              request={averages}
              skipped={categoryAverages?.skipped ?? 0}
              hasRows={hasTableBreakdown}
            />
          )}
          {footer}
        </>
      }
    />
  );
}

function AverageStatus({
  request,
  skipped,
  hasRows,
}: {
  request: NonNullable<PeriodBreakdownCardProps["averages"]>;
  skipped: number;
  hasRows: boolean;
}) {
  const { t } = useTranslation("reports");
  const stale = request.data === null;
  if (request.loading && hasRows)
    return (
      <Text role="status" size="sm">
        {t("reports:loadingAverages")}
      </Text>
    );
  if (request.error || stale)
    return (
      <Group>
        <Text role="alert">
          {stale ? t("reports:averagesStale") : request.error}
        </Text>
        <Button
          variant="light"
          onClick={stale ? () => window.location.reload() : request.retry}
        >
          {stale ? t("reports:reload") : t("reports:retry")}
        </Button>
      </Group>
    );
  if (!skipped) return null;
  return (
    <Text role="alert" size="sm">
      {t("reports:skippedRates", { count: skipped })}
    </Text>
  );
}
