import { useTranslation } from "react-i18next";
import type { MouseEventHandler } from "react";
import { IconChartBar, IconTable } from "@tabler/icons-react";
import type { AgCartesianChartOptions } from "ag-charts-community";
import type { GainsLossesBreakdownNode } from "./-gains-losses-breakdown-types";
import type { GainsLossesChartType } from "../-breakdown/-breakdown-types";
import type { BreakdownBreadcrumb } from "../-breakdown/-breakdown-drill";
import {
  ChartTypeSegmentedControl,
  type ChartTypeOption,
} from "../-selector/-chart-type-segmented-control";
import { DrilldownCardShell } from "../-breakdown/-drilldown-card-shell";
import { GainsLossesTable } from "./-gains-losses-table";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";

type GainsLossesCardProps = {
  grouping?: ReportingGrouping;
  totals?: Pick<
    GainsLossesBreakdownNode,
    "realizedGainLoss" | "unrealizedGainLoss" | "totalGainLoss"
  >;
  selectedChartType: GainsLossesChartType;
  displayDecimals: number;
  tableExpandedGroupsStorageKey: string;
  subtitle: string;
  breadcrumbs: BreakdownBreadcrumb[];
  clampedPath: string[];
  hasGainsLosses: boolean;
  emptyMessage: string;
  hierarchy: GainsLossesBreakdownNode[];
  chartOptions: AgCartesianChartOptions;
  onSelectedChartTypeChange: (value: GainsLossesChartType) => void;
  onDrillPathChange: (nextPath: string[]) => void;
  onChartContainerDoubleClick?: MouseEventHandler<HTMLDivElement> | null;
  onUnitAccountDoubleClick?: (accountId: string) => void;
};

const GAINS_LOSSES_CHART_TYPE_OPTIONS = [
  {
    value: "waterfall",
    icon: <IconChartBar size={16} />,
  },
  {
    value: "table",
    icon: <IconTable size={16} />,
  },
] as const satisfies readonly ChartTypeOption<GainsLossesChartType>[];

export function GainsLossesCard({
  grouping,
  totals,
  selectedChartType,
  displayDecimals,
  tableExpandedGroupsStorageKey,
  subtitle,
  breadcrumbs,
  clampedPath,
  hasGainsLosses,
  emptyMessage,
  hierarchy,
  chartOptions,
  onSelectedChartTypeChange,
  onDrillPathChange,
  onChartContainerDoubleClick,
  onUnitAccountDoubleClick,
}: GainsLossesCardProps) {
  const { t } = useTranslation("reports");

  const isTableView = selectedChartType === "table";
  const hasTableBreakdown = hierarchy.length > 0;

  return (
    <DrilldownCardShell
      title={t("reports:gainsBreakdown")}
      subtitle={subtitle}
      breadcrumbs={breadcrumbs}
      clampedPath={clampedPath}
      hasAmountDiscrepancy={false}
      hasData={isTableView ? hasTableBreakdown : hasGainsLosses}
      emptyMessage={emptyMessage}
      displayMode={isTableView ? "table" : "chart"}
      chartOptions={chartOptions}
      tableContent={
        isTableView ? (
          <GainsLossesTable
            key={tableExpandedGroupsStorageKey}
            grouping={grouping}
            totals={totals}
            hierarchy={hierarchy}
            displayDecimals={displayDecimals}
            expandedGroupsStorageKey={tableExpandedGroupsStorageKey}
            onUnitAccountDoubleClick={onUnitAccountDoubleClick}
          />
        ) : null
      }
      chartContainerTestId="period-gains-losses-breakdown-chart"
      tableContainerTestId="period-gains-losses-breakdown-table"
      onDrillPathChange={onDrillPathChange}
      onChartContainerDoubleClick={onChartContainerDoubleClick}
      showDrillControls={!isTableView}
      drillHint={t("reports:barHelp")}
      headerControls={
        <ChartTypeSegmentedControl
          ariaLabel={t("reports:gainChart")}
          value={selectedChartType}
          options={GAINS_LOSSES_CHART_TYPE_OPTIONS}
          onChange={onSelectedChartTypeChange}
        />
      }
    />
  );
}
