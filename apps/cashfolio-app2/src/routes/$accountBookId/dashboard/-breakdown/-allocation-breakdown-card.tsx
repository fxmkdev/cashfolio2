import { AmountButton } from "../-amount";
import { useDisplay } from "../-display";
import { useTranslation } from "react-i18next";
import { Button, Flex, SegmentedControl, Text } from "@mantine/core";
import type { ReactNode, MouseEventHandler } from "react";
import type {
  PeriodBreakdownChartOptions,
  PeriodBreakdownChartDatum,
} from "./-breakdown-chart-options";
import { AllocationOtherDialog } from "./-allocation-other-dialog";
import { BreakdownTable } from "./-breakdown-table";
import {
  ChartTypeSegmentedControl,
  ALLOCATION_CHART_TYPE_OPTIONS,
} from "../-selector/-chart-type-segmented-control";
import type {
  BreakdownBreadcrumb,
  BreakdownHierarchyNode,
} from "./-breakdown-drill";
import type {
  AllocationBreakdownType,
  AllocationChartType,
} from "./-breakdown-types";
import { DrilldownCardShell } from "./-drilldown-card-shell";

type PeriodAllocationBreakdownCardProps = {
  totalAmount?: number;
  selectedBreakdown: AllocationBreakdownType;
  selectedChartType: AllocationChartType;
  tableExpandedGroupsStorageKey?: string;
  breakdownTitle: string;
  breakdownSubtitle: string;
  breadcrumbs: BreakdownBreadcrumb[];
  clampedPath: string[];
  hasBreakdownAmountDiscrepancy: boolean;
  hasBreakdown: boolean;
  displayDecimals: number;
  currencyFormatter: Intl.NumberFormat;
  emptyBreakdownMessage: string;
  breakdownHierarchy: BreakdownHierarchyNode[];
  chartAmount: number;
  chartAmountLabel: string;
  chartOptions: PeriodBreakdownChartOptions;
  onSelectedBreakdownChange: (value: AllocationBreakdownType) => void;
  onSelectedChartTypeChange: (value: AllocationChartType) => void;
  onDrillPathChange: (nextPath: string[]) => void;
  onBreakdownAccountDoubleClick: (accountId: string) => void;
  onChartContainerDoubleClick?: MouseEventHandler<HTMLDivElement> | null;
  footer?: ReactNode;
  otherRows?: PeriodBreakdownChartDatum[];
  otherSubtotal?: PeriodBreakdownChartDatum;
  isOtherDetailsOpen?: boolean;
  onOpenOtherDetails?: () => void;
  onCloseOtherDetails?: () => void;
  onOtherRowOpen?: (datum: PeriodBreakdownChartDatum) => void;
};

function isAllocationBreakdownType(
  value: string,
): value is AllocationBreakdownType {
  return value === "asset" || value === "liability";
}

export function PeriodAllocationBreakdownCard({
  totalAmount,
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
  currencyFormatter,
  emptyBreakdownMessage,
  breakdownHierarchy,
  chartAmount,
  chartAmountLabel,
  chartOptions,
  onSelectedBreakdownChange,
  onSelectedChartTypeChange,
  onDrillPathChange,
  onBreakdownAccountDoubleClick,
  onChartContainerDoubleClick,
  footer,
  otherRows = [],
  otherSubtotal,
  isOtherDetailsOpen = false,
  onOpenOtherDetails,
  onCloseOtherDetails,
  onOtherRowOpen,
}: PeriodAllocationBreakdownCardProps) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const isTableView = selectedChartType === "table";
  const metric = selectedBreakdown === "asset" ? "assets" : "liabilities";
  const hasTableBreakdown = breakdownHierarchy.length > 0;

  return (
    <DrilldownCardShell
      section="allocation"
      historyMetric={metric}
      title={breakdownTitle}
      subtitle={breakdownSubtitle}
      breadcrumbs={breadcrumbs}
      currentAmount={
        hasBreakdown && (
          <AmountButton
            detail={currencyFormatter.format(chartAmount)}
            label={[
              breadcrumbs.at(-1)?.label,
              currencyFormatter.format(chartAmount),
            ].join(" · ")}
          >
            {chartAmountLabel}
          </AmountButton>
        )
      }
      clampedPath={clampedPath}
      hasAmountDiscrepancy={hasBreakdownAmountDiscrepancy}
      hasData={isTableView ? hasTableBreakdown : hasBreakdown}
      emptyMessage={emptyBreakdownMessage}
      displayMode={isTableView ? "table" : "chart"}
      chartOptions={chartOptions}
      tableContent={
        isTableView ? (
          <BreakdownTable
            metric={metric}
            key={tableExpandedGroupsStorageKey}
            totalAmount={totalAmount}
            hierarchy={breakdownHierarchy}
            valueHeaderName={[t("reports:balance"), display?.closing]
              .filter(Boolean)
              .join(" · ")}
            displayDecimals={displayDecimals}
            onAccountDoubleClick={onBreakdownAccountDoubleClick}
            expandedGroupsStorageKey={tableExpandedGroupsStorageKey}
          />
        ) : null
      }
      chartContainerTestId="period-allocation-breakdown-chart"
      tableContainerTestId="period-allocation-breakdown-table"
      onDrillPathChange={onDrillPathChange}
      onChartContainerDoubleClick={onChartContainerDoubleClick}
      showDrillControls={!isTableView}
      drillHint={t("reports:allocationHelp")}
      headerControls={
        <Flex gap="md" wrap="wrap" justify="flex-end">
          <ChartTypeSegmentedControl
            ariaLabel={t("reports:allocationChart")}
            value={selectedChartType}
            options={ALLOCATION_CHART_TYPE_OPTIONS}
            onChange={onSelectedChartTypeChange}
          />
          <SegmentedControl
            size="sm"
            aria-label={t("reports:allocationType")}
            value={selectedBreakdown}
            onChange={(value) => {
              if (isAllocationBreakdownType(value)) {
                onSelectedBreakdownChange(value);
              }
            }}
            data={[
              { label: t("reports:assets"), value: "asset" },
              { label: t("reports:liabilities"), value: "liability" },
            ]}
          />
        </Flex>
      }
      footer={
        <>
          {!isTableView && otherRows.length > 0 ? (
            <Button
              variant="subtle"
              size="compact-sm"
              mt="sm"
              onClick={onOpenOtherDetails}
            >
              {t("reports:viewOther")}
            </Button>
          ) : null}
          {otherSubtotal && onCloseOtherDetails && onOtherRowOpen ? (
            <AllocationOtherDialog
              metric={metric}
              currencyFormatter={currencyFormatter}
              opened={isOtherDetailsOpen}
              onClose={onCloseOtherDetails}
              rows={otherRows}
              subtotal={otherSubtotal}
              onRowOpen={onOtherRowOpen}
            />
          ) : null}
          <Text size="sm" c="dimmed" mt="md">
            {selectedBreakdown === "asset"
              ? t("reports:assetsHelp")
              : t("reports:liabilitiesHelp")}
          </Text>
          {footer}
        </>
      }
    />
  );
}
