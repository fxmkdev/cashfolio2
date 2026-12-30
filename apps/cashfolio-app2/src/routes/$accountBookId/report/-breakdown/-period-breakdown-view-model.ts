import { useTranslation } from "react-i18next";
import { useCallback, useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { getPeriodOverview } from "@/server/period";
import {
  getBreakdownDrillState,
  isBreakdownNodeDrillable,
  parseBreakdownAccountId,
} from "./-breakdown-drill";
import {
  type PeriodBreakdownChartDatum,
  type PeriodBreakdownNodeDatum,
  usePeriodBreakdownChartOptions,
} from "./-breakdown-chart-options";
import type { BreakdownChartType, BreakdownType } from "./-breakdown-types";
import type { BreakdownAverages } from "./-use-breakdown-averages";
import { withBreakdownComparisons } from "./-breakdown-comparisons";

type PeriodOverview = Awaited<ReturnType<typeof getPeriodOverview>>;

type DrillPathByBreakdown = Record<BreakdownType, string[]>;
type DrillPathByBreakdownUpdater =
  | DrillPathByBreakdown
  | ((previousValue: DrillPathByBreakdown) => DrillPathByBreakdown);

export type PeriodBreakdownViewModel = {
  activeBreakdown: PeriodOverview["expenseBreakdown"];
  effectiveSelectedChartType: BreakdownChartType;
  breakdownTitle: string;
  averageLabel: string;
  breakdownTableExpandedGroupsStorageKey: string;
  breakdownSubtitle: string;
  drillState: ReturnType<typeof getBreakdownDrillState>;
  hasBreakdownAmountDiscrepancy: boolean;
  hasBreakdown: boolean;
  emptyBreakdownMessage: string;
  chartOptions: ReturnType<typeof usePeriodBreakdownChartOptions>;
  updateSelectedBreakdownPath: (nextPath: string[]) => void;
  handleChartContainerDoubleClick: (() => void) | null;
};

export function usePeriodBreakdownViewModel(args: {
  averages?: BreakdownAverages | null;
  accountBookId: string;
  overview: PeriodOverview;
  selectedBreakdown: BreakdownType;
  selectedChartType: BreakdownChartType;
  drillPathByBreakdown: DrillPathByBreakdown;
  setDrillPathByBreakdown: (nextValue: DrillPathByBreakdownUpdater) => void;
  currencyFormatter: Intl.NumberFormat;
  percentageFormatter: Intl.NumberFormat;
  colors: DashboardChartThemeColors;
  onBreakdownAccountDoubleClick: (accountId: string) => void;
}): PeriodBreakdownViewModel {
  const { t } = useTranslation("reports");

  const {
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
  } = args;

  const activeBreakdown = useMemo(() => {
    if (selectedBreakdown === "expense") {
      return overview.expenseBreakdown;
    }
    if (selectedBreakdown === "income") {
      return overview.incomeBreakdown;
    }
    return overview.cashFlowBreakdown;
  }, [
    overview.cashFlowBreakdown,
    overview.expenseBreakdown,
    overview.incomeBreakdown,
    selectedBreakdown,
  ]);

  const effectiveSelectedChartType = selectedChartType;
  const breakdownTitle =
    selectedBreakdown === "expense"
      ? t("reports:expensesBreakdown")
      : selectedBreakdown === "income"
        ? t("reports:incomeBreakdown")
        : t("reports:cashBreakdown");
  const breakdownTableExpandedGroupsStorageKey = `cashfolio:periodExpandedGroups:${accountBookId}:breakdown:${selectedBreakdown}`;
  const breakdownRootLabel =
    selectedBreakdown === "expense"
      ? t("reports:allExpenses")
      : selectedBreakdown === "income"
        ? t("reports:allIncome")
        : t("reports:allCash");
  const drillState = useMemo(
    () =>
      getBreakdownDrillState({
        hierarchy: activeBreakdown.hierarchy,
        path: drillPathByBreakdown[selectedBreakdown],
        rootLabel: breakdownRootLabel,
      }),
    [
      activeBreakdown.hierarchy,
      breakdownRootLabel,
      drillPathByBreakdown,
      selectedBreakdown,
    ],
  );

  const breakdownSubtitle = useMemo(() => {
    const isTopLevel = drillState.clampedPath.length === 0;

    if (isTopLevel) {
      if (selectedBreakdown === "expense") {
        return t("reports:expenseGroups");
      }
      if (selectedBreakdown === "income") {
        return t("reports:incomeGroups");
      }
      return t("reports:cashGroups");
    }

    if (selectedBreakdown === "expense") {
      return t("reports:subExpenses");
    }
    if (selectedBreakdown === "income") {
      return t("reports:subIncome");
    }
    return t("reports:subCash");
  }, [t, drillState.clampedPath.length, selectedBreakdown]);

  const currentBreakdownLevelTotalAmount = useMemo(
    () =>
      drillState.currentNodes.reduce(
        (sum, breakdownNode) => sum + breakdownNode.amount,
        0,
      ),
    [drillState.currentNodes],
  );
  const currentBreakdownLevelAbsoluteAmount = useMemo(
    () =>
      drillState.currentNodes.reduce(
        (sum, breakdownNode) => sum + Math.abs(breakdownNode.amount),
        0,
      ),
    [drillState.currentNodes],
  );

  const chartData = useMemo<PeriodBreakdownChartDatum[]>(
    () =>
      drillState.currentNodes.map((item) => {
        const percentageTotal =
          selectedBreakdown === "cashFlow"
            ? currentBreakdownLevelAbsoluteAmount
            : currentBreakdownLevelTotalAmount;
        const percentage =
          percentageTotal <= 0
            ? 0
            : ((selectedBreakdown === "cashFlow"
                ? Math.abs(item.amount)
                : item.amount) /
                percentageTotal) *
              100;

        return {
          id: item.id,
          label: item.label,
          kind: item.kind,
          amount: item.amount,
          percentage,
          isDrillable: isBreakdownNodeDrillable(item),
          amountLabel: currencyFormatter.format(item.amount),
          percentageLabel: `${percentageFormatter.format(percentage)}%`,
        };
      }),
    [
      currentBreakdownLevelAbsoluteAmount,
      currentBreakdownLevelTotalAmount,
      currencyFormatter,
      drillState.currentNodes,
      percentageFormatter,
      selectedBreakdown,
    ],
  );

  const hasBreakdown = chartData.length > 0;
  const currentBreakdownNodeId =
    drillState.currentPathNodes[drillState.currentPathNodes.length - 1]?.id ??
    null;

  const hasBreakdownAmountDiscrepancy = useMemo(() => {
    if (currentBreakdownNodeId == null) {
      return activeBreakdown.hasHiddenAmountDiscrepancy;
    }

    return activeBreakdown.hiddenAmountDiscrepancyNodeIds.includes(
      currentBreakdownNodeId,
    );
  }, [
    activeBreakdown.hasHiddenAmountDiscrepancy,
    activeBreakdown.hiddenAmountDiscrepancyNodeIds,
    currentBreakdownNodeId,
  ]);

  const updateSelectedBreakdownPath = useCallback(
    (nextPath: string[]) => {
      setDrillPathByBreakdown((previousDrillPathByBreakdown) => ({
        ...previousDrillPathByBreakdown,
        [selectedBreakdown]: nextPath,
      }));
    },
    [selectedBreakdown, setDrillPathByBreakdown],
  );

  const handleNodeDoubleClick = useCallback(
    (datum: PeriodBreakdownNodeDatum) => {
      if (datum.kind === "group") {
        if (!datum.isDrillable || drillState.clampedPath.includes(datum.id)) {
          return;
        }

        updateSelectedBreakdownPath([...drillState.clampedPath, datum.id]);
        return;
      }

      const accountId = parseBreakdownAccountId(datum.id);
      if (!accountId) {
        return;
      }

      onBreakdownAccountDoubleClick(accountId);
    },
    [
      drillState.clampedPath,
      onBreakdownAccountDoubleClick,
      updateSelectedBreakdownPath,
    ],
  );

  const averageLabel =
    overview.selectedGranularity === "month"
      ? t("reports:averageColumn")
      : args.averages
        ? t("reports:yearlyAverage", { count: args.averages.count })
        : t("reports:historicalAverage");
  const comparedData = useMemo(
    () =>
      args.averages &&
      selectedChartType === "bar" &&
      selectedBreakdown !== "cashFlow"
        ? withBreakdownComparisons(
            chartData,
            args.averages[selectedBreakdown],
            currencyFormatter,
            averageLabel,
            overview.selectedGranularity !== "month",
          )
        : chartData,
    [
      chartData,
      args.averages,
      currencyFormatter,
      selectedBreakdown,
      selectedChartType,
      averageLabel,
      overview.selectedGranularity,
    ],
  );
  const chartOptions = usePeriodBreakdownChartOptions({
    chartData: comparedData,
    colorBySign: selectedBreakdown === "cashFlow",
    colors,
    onNodeDoubleClick: handleNodeDoubleClick,
  });

  const handleChartContainerDoubleClick = useMemo(() => {
    if (chartData.length !== 1) {
      return null;
    }

    return () => {
      const onlyNode = chartData[0];
      if (onlyNode) {
        handleNodeDoubleClick(onlyNode);
      }
    };
  }, [chartData, handleNodeDoubleClick]);

  const emptyBreakdownMessage =
    selectedBreakdown === "expense"
      ? t("reports:noExpenses")
      : selectedBreakdown === "income"
        ? t("reports:noIncome")
        : t("reports:noCash");

  return {
    activeBreakdown,
    effectiveSelectedChartType,
    breakdownTitle,
    averageLabel,
    breakdownTableExpandedGroupsStorageKey,
    breakdownSubtitle,
    drillState,
    hasBreakdownAmountDiscrepancy,
    hasBreakdown,
    emptyBreakdownMessage,
    chartOptions,
    updateSelectedBreakdownPath,
    handleChartContainerDoubleClick,
  };
}
