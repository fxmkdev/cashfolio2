import { Button, Group } from "@mantine/core";
import { useDisplay } from "../-display";
import { getReportNodeLabel } from "../-breakdown/-account-label";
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
  currentNodes: GainsLossesBreakdownNode[];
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
  currentNodes,
  chartOptions,
  onSelectedChartTypeChange,
  onDrillPathChange,
  onChartContainerDoubleClick,
  onUnitAccountDoubleClick,
}: GainsLossesCardProps) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const isTableView = selectedChartType === "table";
  const hasTableBreakdown = hierarchy.length > 0;
  const nonDrawable = display
    ? currentNodes.filter(
        (node) =>
          node.totalGainLoss === 0 ||
          display.gainLoss(node).total.value === null,
      )
    : [];

  return (
    <DrilldownCardShell
      section="gains"
      historyMetric="gainsLosses"
      title={t("reports:gainsBreakdown")}
      subtitle={subtitle}
      breadcrumbs={breadcrumbs}
      clampedPath={clampedPath}
      hasAmountDiscrepancy={false}
      hasData={isTableView ? hasTableBreakdown : hasGainsLosses}
      emptyMessage={emptyMessage}
      displayMode={isTableView ? "table" : "chart"}
      chartKey={
        display &&
        nonDrawable.length > 0 && (
          <Group gap="xs">
            {nonDrawable.map((node) => {
              const figure = display.gainLoss(node).total;

              const label = getReportNodeLabel(node);
              return (
                <Button
                  key={node.id}
                  variant="light"
                  size="compact-sm"
                  title={display.tooltip(figure)}
                  aria-label={[
                    label,
                    display.caption,
                    display.tooltip(figure),
                  ].join(" · ")}
                  onClick={() =>
                    node.account
                      ? onUnitAccountDoubleClick?.(node.account.id)
                      : onDrillPathChange([...clampedPath, node.id])
                  }
                >
                  {label} · {display.format(figure, "chart")}
                </Button>
              );
            })}
          </Group>
        )
      }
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
