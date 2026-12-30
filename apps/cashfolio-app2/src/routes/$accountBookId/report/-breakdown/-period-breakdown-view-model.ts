import {
  useComparisonLegend,
  type ComparisonLegendModel,
} from "./-comparison-legend";
import type { BreakdownComparison } from "./-use-breakdown-comparisons";
import type { comparisonTree } from "./-breakdown-table-rows";
import { createChangeFormatter } from "../-history/yearly-history";
import { useTranslation } from "react-i18next";
import { useCallback, useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { moneySum, toMoneyNumber } from "@/shared/money";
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
import { useBreakdownComparisons } from "./-breakdown-comparisons";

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
  categoryLegend?: ComparisonLegendModel;
  chartOptions: ReturnType<typeof usePeriodBreakdownChartOptions>;
  updateSelectedBreakdownPath: (nextPath: string[]) => void;
  handleChartContainerDoubleClick: (() => void) | null;
};

function buildChartData(
  nodes: PeriodBreakdownViewModel["drillState"]["currentNodes"],
  tree: ReturnType<typeof comparisonTree> | undefined,
  cashFlow: boolean,
  currencyFormatter: Intl.NumberFormat,
  percentageFormatter: Intl.NumberFormat,
): PeriodBreakdownChartDatum[] {
  const change = createChangeFormatter(currencyFormatter);
  const shareAmount = (amount: number) =>
    cashFlow ? Math.abs(amount) : amount;
  const total = toMoneyNumber(
    moneySum(nodes.map((node) => shareAmount(node.amount))),
  );
  return nodes.map((item) => {
    const percentage =
      total <= 0 ? 0 : (shareAmount(item.amount) / total) * 100;
    const row = tree?.byId?.get(item.id);
    const unavailable = row?.value === null;
    const baseline = row?.baseline;
    return {
      id: item.id,
      ...(row && {
        current: row.value,
        baseline,
        baselineLabel:
          baseline == null ? "—" : currencyFormatter.format(baseline),
        changeLabel:
          baseline == null || unavailable ? "—" : change(item.amount, baseline),
      }),
      label: item.label,
      kind: item.kind,
      amount: item.amount,
      percentage,
      isDrillable: isBreakdownNodeDrillable(item),
      amountLabel: unavailable ? "—" : currencyFormatter.format(item.amount),
      percentageLabel:
        unavailable || total <= 0
          ? "—"
          : `${percentageFormatter.format(percentage)}%`,
    };
  });
}

export function usePeriodBreakdownViewModel(args: {
  averages?: BreakdownAverages | null;
  tree?: ReturnType<typeof comparisonTree>;
  comparison?: BreakdownComparison;
  accountBookId: string;
  overview: PeriodOverview;
  selectedBreakdown: BreakdownType;
  selectedChartType: BreakdownChartType;
  drillPathByBreakdown: DrillPathByBreakdown;
  setDrillPathByBreakdown: (nextValue: DrillPathByBreakdownUpdater) => void;
  currencyFormatter: Intl.NumberFormat;
  percentageFormatter: Intl.NumberFormat;
  colors: DashboardChartThemeColors;
  onBreakdownAccountDoubleClick: (accountId: string, period?: string) => void;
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

  const { tree, comparison } = args;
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
  const hierarchy = tree?.hierarchy ?? activeBreakdown.hierarchy;
  const drillState = useMemo(
    () =>
      getBreakdownDrillState({
        hierarchy,
        path: drillPathByBreakdown[selectedBreakdown],
        rootLabel: breakdownRootLabel,
      }),
    [hierarchy, breakdownRootLabel, drillPathByBreakdown, selectedBreakdown],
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

  const chartData = useMemo(
    () =>
      buildChartData(
        drillState.currentNodes,
        tree,
        selectedBreakdown === "cashFlow",
        currencyFormatter,
        percentageFormatter,
      ),
    [
      drillState.currentNodes,
      tree,
      selectedBreakdown,
      currencyFormatter,
      percentageFormatter,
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
    (datum: PeriodBreakdownNodeDatum, _event?: Event, previous = false) => {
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

      if (previous) {
        if (comparison?.previousPeriod)
          onBreakdownAccountDoubleClick(accountId, comparison.previousPeriod);
      } else onBreakdownAccountDoubleClick(accountId);
    },
    [
      comparison?.previousPeriod,
      drillState.clampedPath,
      onBreakdownAccountDoubleClick,
      updateSelectedBreakdownPath,
    ],
  );

  const { averageLabel, comparedData } = useBreakdownComparisons({
    chartData,
    averages: args.averages,
    sharedAverage: comparison?.sharedAverage,
    currencyFormatter,
    monthly: overview.selectedGranularity === "month",
    selectedBreakdown,
    selectedChartType,
  });
  const { visible, legend: categoryLegend } = useComparisonLegend(
    comparedData,
    comparison?.values
      ? JSON.stringify([
          accountBookId,
          overview.selectedPeriodValue,
          selectedBreakdown,
          drillState.clampedPath,
          comparison.previousPeriod,
        ])
      : undefined,
  );
  const chartOptions = usePeriodBreakdownChartOptions({
    chartData: visible,
    comparisonLabel: comparison?.values ? comparison.label : undefined,
    colorBySign: selectedBreakdown === "cashFlow",
    colors,
    onNodeDoubleClick: handleNodeDoubleClick,
  });

  const handleChartContainerDoubleClick = useMemo(() => {
    if (
      visible.length === 0 ||
      chartData.length !== 1 ||
      (comparison?.values && chartData[0].kind !== "group")
    ) {
      return null;
    }

    return () => {
      const onlyNode = chartData[0];
      if (onlyNode) {
        handleNodeDoubleClick(onlyNode);
      }
    };
  }, [chartData, handleNodeDoubleClick, comparison?.values, visible.length]);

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
    categoryLegend,
    updateSelectedBreakdownPath,
    handleChartContainerDoubleClick,
  };
}
