import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Flex,
  Group,
  SegmentedControl,
  Text,
} from "@mantine/core";
import { formatRollingPeriodLabel } from "@/shared/reporting/period";
import { useUserLocale } from "@/user-locale-context";
import type {
  BreakdownComparison,
  useCategoryComparisons,
} from "./-use-breakdown-comparisons";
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
  comparison?: BreakdownComparison;
  comparisonRequest: ReturnType<typeof useCategoryComparisons>["request"];
  averages: ReturnType<typeof useBreakdownAverages>;
  averageLabel: string;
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
  onBreakdownAccountDoubleClick: (accountId: string, period?: string) => void;
  onChartContainerDoubleClick?: (() => void) | null;
  footer?: ReactNode;
};

function isBreakdownType(value: string): value is BreakdownType {
  return value === "expense" || value === "income" || value === "cashFlow";
}

export function PeriodBreakdownCard({
  averages,
  averageLabel,
  comparison,
  comparisonRequest,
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
  const showComparisonKey = !isTableView && comparison?.values && hasBreakdown;
  const hasTableBreakdown =
    breakdownHierarchy.length > 0 ||
    !!unvaluedRows?.length ||
    !!categoryAverages?.rows.length ||
    !!comparison?.values?.rows.length;
  function formatAverageTooltip() {
    if (!averages?.data) return undefined;
    if (!windowData)
      return averages.monthly
        ? t("calendar:noClosedMonths")
        : t("reports:insufficientAverage");
    if (averages.monthly) {
      const { from, to } = windowData.ranges[0];
      return t("reports:averageRange", {
        range: formatRollingPeriodLabel(new Date(from), new Date(to), locale),
        count: windowData.count,
      });
    }
    const dates = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    });
    return new Intl.ListFormat(locale).format(
      windowData.ranges.map(({ from, to }) =>
        dates.formatRange(new Date(from), new Date(to)),
      ),
    );
  }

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
      subtitle={
        comparison && !showComparisonKey
          ? [breakdownSubtitle, comparison.caption].join(" · ")
          : breakdownSubtitle
      }
      breadcrumbs={breadcrumbs}
      clampedPath={clampedPath}
      hasAmountDiscrepancy={hasBreakdownAmountDiscrepancy}
      hasData={isTableView ? hasTableBreakdown : hasBreakdown}
      emptyMessage={
        comparisonRequest.loading
          ? t("reports:loadingComparison")
          : averages?.loading
            ? t("reports:loadingAverages")
            : emptyBreakdownMessage
      }
      displayMode={isTableView ? "table" : "chart"}
      chartKey={
        showComparisonKey && (
          <Group
            gap="md"
            justify="center"
            fz="sm"
            data-testid="period-breakdown-key"
          >
            <Group gap={6}>
              <Box aria-hidden w={18} h={9} bg="currentColor" />
              {t("reports:currentPeriod")}
            </Group>
            <Group gap={6} wrap="nowrap">
              <Box
                aria-hidden
                w={3}
                h={16}
                bg="currentColor"
                style={{ flexShrink: 0 }}
              />
              {comparison.caption}
            </Group>
          </Group>
        )
      }
      chartOptions={chartOptions}
      tableContent={
        isTableView ? (
          <BreakdownTable
            comparison={comparison}
            totalAmount={tableTotal}
            unvaluedRows={unvaluedRows}
            averages={categoryAverages}
            averageLabel={averageLabel}
            averageTooltip={formatAverageTooltip()}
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
      drillHint={t("reports:drillHelp")}
      headerControls={controls}
      footer={
        <>
          {comparison && (
            <BreakdownStatus
              comparisonLabel={comparison.label}
              request={comparisonRequest}
              skipped={comparison.values?.skipped ?? 0}
              hasRows={isTableView ? hasTableBreakdown : hasBreakdown}
            />
          )}
          {averages && !comparison?.sharedAverage && (
            <BreakdownStatus
              averageLabel={averageLabel}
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

function BreakdownStatus({
  comparisonLabel,
  averageLabel,
  request,
  skipped,
  hasRows,
}: {
  comparisonLabel?: string;
  averageLabel?: string;
  request: PeriodBreakdownCardProps["comparisonRequest"];
  skipped: number;
  hasRows: boolean;
}) {
  const { t } = useTranslation("reports");
  const stale = request.data === null;
  if (request.loading && hasRows)
    return (
      <Text role="status" size="sm">
        {comparisonLabel
          ? t("reports:loadingComparison")
          : t("reports:loadingAverages")}
      </Text>
    );
  if (request.error || stale)
    return (
      <Group>
        <Text role="alert">
          {stale
            ? comparisonLabel
              ? t("reports:comparisonStale")
              : t("reports:averagesStale")
            : request.error}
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
      {comparisonLabel ?? averageLabel} ·{" "}
      {t("reports:skippedRates", { count: skipped })}
    </Text>
  );
}
