import { useDisplay } from "./-display";
import { useTranslation } from "react-i18next";
import { Alert, Grid, SimpleGrid, Stack } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useCallback } from "react";
import type { ReportPageViewProps } from "./-page-view";
import type { useReportPageSessionState } from "./-selector/-page-session-state";
import type { UserLocale } from "@/user-locale";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { PeriodAllocationBreakdownCard } from "./-breakdown/-allocation-breakdown-card";
import { ContributionChartCard } from "./-contribution-chart-card";
import { PeriodBreakdownCard } from "./-breakdown/-breakdown-card";
import { useCategoryComparisons } from "./-breakdown/-use-breakdown-comparisons";
import type { useBreakdownAverages } from "./-breakdown/-use-breakdown-averages";
import { GainsLossesCard } from "./-gains-losses/-gains-losses-card";
import { usePeriodAllocationBreakdownViewModel } from "./-breakdown/-period-allocation-breakdown-view-model";
import { usePeriodBreakdownViewModel } from "./-breakdown/-period-breakdown-view-model";
import { usePeriodGainsLossesViewModel } from "./-period-gains-losses-view-model";
import { useSyncedReportDrillPaths } from "./-report-page-drill-path-sync";

type Props = Pick<
  ReportPageViewProps,
  | "accountBookId"
  | "loadBreakdownAverages"
  | "loadBreakdownComparisons"
  | "overview"
  | "onBreakdownAccountDoubleClick"
  | "onGainLossUnitAccountDoubleClick"
> & {
  comparisonPaused: boolean;
  session: ReturnType<typeof useReportPageSessionState>;
  userLocale: UserLocale;
  colors: DashboardChartThemeColors;
  waterfallPalette: { positive: string; negative: string; total: string };
  currencyFormatter: Intl.NumberFormat;
  percentageFormatter: Intl.NumberFormat;
  referenceCurrencyDisplayDecimals: number;
};

function useAnalysisModels(
  {
    comparisonPaused,
    accountBookId,
    overview,
    session,
    currencyFormatter,
    percentageFormatter,
    colors,
    waterfallPalette,
    onBreakdownAccountDoubleClick,
    onGainLossUnitAccountDoubleClick,
  }: Props,
  averages: ReturnType<typeof useBreakdownAverages>,
  {
    trees,
    comparison,
    pendingComparison,
  }: ReturnType<typeof useCategoryComparisons>,
) {
  const {
    selectedGrouping,
    selectedBreakdown,
    selectedChartType,
    selectedAllocationBreakdown,
    selectedAllocationChartType,
    selectedGainsLossesChartType,
    drillPathByBreakdown,
    drillPathByAllocationBreakdown,
    drillPathByGainsLosses,
    setDrillPathByBreakdown,
    setDrillPathByAllocationBreakdown,
    setDrillPathByGainsLosses,
  } = session;
  const accountBreakdowns =
    overview.accountBreakdownsByGrouping[selectedGrouping];
  // The selected range alone cannot tell us whether a comparison-only path
  // still exists. Clamp it for rendering, but keep the saved path for Total.
  useSyncedReportDrillPaths({
    pendingComparison: pendingComparison || comparisonPaused,
    drillPathByBreakdown,
    drillPathByAllocationBreakdown,
    drillPathByGainsLosses,
    expenseBreakdownHierarchy: trees.expense.hierarchy,
    incomeBreakdownHierarchy: trees.income.hierarchy,
    assetBreakdownHierarchy: accountBreakdowns.assetBreakdown.hierarchy,
    liabilityBreakdownHierarchy: accountBreakdowns.liabilityBreakdown.hierarchy,
    gainsLossesBreakdownHierarchy:
      accountBreakdowns.gainsLossesBreakdown.hierarchy,
    setDrillPathByBreakdown,
    setDrillPathByAllocationBreakdown,
    setDrillPathByGainsLosses,
  });
  const breakdown = usePeriodBreakdownViewModel({
    comparison,
    tree: trees[selectedBreakdown],
    averages: averages?.data?.averages,
    accountBookId,
    overview,
    selectedBreakdown,
    selectedChartType,
    drillPathByBreakdown,
    setDrillPathByBreakdown,
    currencyFormatter,
    percentageFormatter,
    colors,
    onBreakdownAccountDoubleClick,
  });
  const onAllocationBreakdownAccountDoubleClick = useCallback(
    (accountId: string) => {
      if (accountId.startsWith("virtual:")) {
        return;
      }

      onBreakdownAccountDoubleClick(accountId);
    },
    [onBreakdownAccountDoubleClick],
  );

  const allocationBreakdown = usePeriodAllocationBreakdownViewModel({
    accountBookId,
    overview,
    grouping: selectedGrouping,
    selectedAllocationBreakdown,
    selectedAllocationChartType,
    drillPathByAllocationBreakdown,
    setDrillPathByAllocationBreakdown,
    currencyFormatter,
    percentageFormatter,
    colors,
    onBreakdownAccountDoubleClick: onAllocationBreakdownAccountDoubleClick,
  });
  const gainsLosses = usePeriodGainsLossesViewModel({
    accountBookId,
    grouping: selectedGrouping,
    gainsLossesBreakdown: accountBreakdowns.gainsLossesBreakdown,
    selectedGainsLossesChartType,
    drillPathByGainsLosses,
    setDrillPathByGainsLosses,
    currencyFormatter,
    colors,
    waterfallPalette,
    onUnitAccountDoubleClick: onGainLossUnitAccountDoubleClick,
  });

  return {
    breakdown,
    allocationBreakdown,
    gainsLosses,
    accountBreakdowns,
    onAllocationBreakdownAccountDoubleClick,
  };
}

export function ReportAnalysisSection(props: Props) {
  const { t } = useTranslation("reports");

  const {
    overview,
    session,
    currencyFormatter,
    referenceCurrencyDisplayDecimals,
    userLocale,
    colors,
    waterfallPalette,
    onBreakdownAccountDoubleClick,
    onGainLossUnitAccountDoubleClick,
  } = props;
  const display = useDisplay();
  const { selectedGrouping } = session;
  const comparisons = useCategoryComparisons(props);
  const { comparison, averages } = comparisons;
  const {
    breakdown,
    allocationBreakdown,
    gainsLosses,
    accountBreakdowns,
    onAllocationBreakdownAccountDoubleClick,
  } = useAnalysisModels(props, averages, comparisons);
  return (
    <Stack gap="lg" data-testid="period-analysis-section">
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="lg">
        <ContributionChartCard
          stats={overview.stats}
          currencyFormatter={currencyFormatter}
          locale={userLocale}
          colors={colors}
          waterfallPalette={waterfallPalette}
        />

        <PeriodAllocationBreakdownCard
          currencyFormatter={currencyFormatter}
          totalAmount={
            allocationBreakdown.activeAllocationBreakdown.totalAmount
          }
          selectedBreakdown={session.selectedAllocationBreakdown}
          selectedChartType={session.selectedAllocationChartType}
          tableExpandedGroupsStorageKey={
            allocationBreakdown.allocationTableExpandedGroupsStorageKey
          }
          breakdownTitle={allocationBreakdown.allocationBreakdownTitle}
          breakdownSubtitle={t("reports:periodCurrency", {
            period:
              display?.closing ??
              allocationBreakdown.allocationBreakdownSubtitle,
            currency: overview.referenceCurrency,
          })}
          breadcrumbs={allocationBreakdown.allocationDrillState.breadcrumbs}
          clampedPath={allocationBreakdown.allocationDrillState.clampedPath}
          hasBreakdownAmountDiscrepancy={
            allocationBreakdown.hasAllocationBreakdownAmountDiscrepancy
          }
          hasBreakdown={allocationBreakdown.hasAllocationBreakdown}
          displayDecimals={referenceCurrencyDisplayDecimals}
          emptyBreakdownMessage={
            allocationBreakdown.emptyAllocationBreakdownMessage
          }
          breakdownHierarchy={
            allocationBreakdown.activeAllocationBreakdown.hierarchy
          }
          chartAmount={allocationBreakdown.currentAllocationLevelTotalAmount}
          chartAmountLabel={allocationBreakdown.totalAllocationAmountLabel}
          chartOptions={allocationBreakdown.allocationChartOptions}
          otherRows={allocationBreakdown.otherRows}
          otherSubtotal={allocationBreakdown.otherSubtotal}
          isOtherDetailsOpen={allocationBreakdown.isOtherDetailsOpen}
          onOpenOtherDetails={allocationBreakdown.openOtherDetails}
          onCloseOtherDetails={allocationBreakdown.closeOtherDetails}
          onOtherRowOpen={allocationBreakdown.onOtherRowOpen}
          onSelectedBreakdownChange={session.setSelectedAllocationBreakdown}
          onSelectedChartTypeChange={session.setSelectedAllocationChartType}
          onDrillPathChange={
            allocationBreakdown.updateSelectedAllocationBreakdownPath
          }
          onBreakdownAccountDoubleClick={
            onAllocationBreakdownAccountDoubleClick
          }
          onChartContainerDoubleClick={
            allocationBreakdown.handleAllocationChartContainerDoubleClick
          }
          footer={
            allocationBreakdown.hasAllocationPartialData ? (
              <Alert
                mt="md"
                variant="light"
                color="yellow"
                icon={<IconAlertTriangle size={16} />}
                title={t("reports:partialData")}
              >
                {allocationBreakdown.allocationPartialDataNotes}
              </Alert>
            ) : null
          }
        />
      </SimpleGrid>

      <Grid gap="lg">
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <PeriodBreakdownCard
            comparison={comparison}
            comparisonRequest={comparisons.request}
            averages={averages}
            averageLabel={breakdown.averageLabel}
            selectedBreakdown={session.selectedBreakdown}
            selectedChartType={session.selectedChartType}
            tableExpandedGroupsStorageKey={
              breakdown.breakdownTableExpandedGroupsStorageKey
            }
            breakdownTitle={breakdown.breakdownTitle}
            breakdownSubtitle={
              display
                ? t("reports:periodCurrency", {
                    period: display.caption,
                    currency: overview.referenceCurrency,
                  })
                : averages && session.selectedChartType === "table"
                  ? t("reports:amounts", {
                      currency: overview.referenceCurrency,
                    })
                  : breakdown.breakdownSubtitle
            }
            breadcrumbs={breakdown.drillState.breadcrumbs}
            clampedPath={breakdown.drillState.clampedPath}
            hasBreakdownAmountDiscrepancy={
              breakdown.hasBreakdownAmountDiscrepancy &&
              !comparison?.values &&
              !(
                session.selectedChartType === "table" &&
                breakdown.activeBreakdown.tableHierarchy
              )
            }
            hasBreakdown={breakdown.hasBreakdown}
            unvaluedRows={breakdown.activeBreakdown.unvaluedRows}
            displayDecimals={referenceCurrencyDisplayDecimals}
            emptyBreakdownMessage={breakdown.emptyBreakdownMessage}
            breakdownHierarchy={
              breakdown.activeBreakdown.tableHierarchy ??
              breakdown.activeBreakdown.hierarchy
            }
            tableTotal={
              session.selectedBreakdown === "expense"
                ? overview.stats.expenses
                : overview.stats.income
            }
            chartOptions={breakdown.chartOptions}
            onSelectedBreakdownChange={session.setSelectedBreakdown}
            onSelectedChartTypeChange={session.setSelectedChartType}
            onDrillPathChange={breakdown.updateSelectedBreakdownPath}
            onBreakdownAccountDoubleClick={onBreakdownAccountDoubleClick}
            onChartContainerDoubleClick={
              breakdown.handleChartContainerDoubleClick
            }
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 6 }}>
          <GainsLossesCard
            grouping={selectedGrouping}
            totals={accountBreakdowns.gainsLossesBreakdown}
            selectedChartType={session.selectedGainsLossesChartType}
            displayDecimals={referenceCurrencyDisplayDecimals}
            tableExpandedGroupsStorageKey={
              gainsLosses.gainsLossesTableExpandedGroupsStorageKey
            }
            subtitle={t("reports:periodCurrency", {
              period: display?.caption ?? gainsLosses.gainsLossesSubtitle,
              currency: overview.referenceCurrency,
            })}
            breadcrumbs={gainsLosses.gainsLossesDrillState.breadcrumbs}
            clampedPath={gainsLosses.gainsLossesDrillState.clampedPath}
            hasGainsLosses={gainsLosses.hasGainsLosses}
            emptyMessage={gainsLosses.emptyGainsLossesMessage}
            hierarchy={accountBreakdowns.gainsLossesBreakdown.hierarchy}
            currentNodes={gainsLosses.gainsLossesDrillState.currentNodes}
            chartOptions={gainsLosses.gainsLossesChartOptions}
            onSelectedChartTypeChange={session.setSelectedGainsLossesChartType}
            onDrillPathChange={gainsLosses.updateGainsLossesDrillPath}
            onChartContainerDoubleClick={
              gainsLosses.handleChartContainerDoubleClick
            }
            onUnitAccountDoubleClick={onGainLossUnitAccountDoubleClick}
          />
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
