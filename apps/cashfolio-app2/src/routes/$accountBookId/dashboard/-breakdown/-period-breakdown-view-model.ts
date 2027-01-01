import { useDisplay, type ReportDisplay } from "../-display";
import type { BreakdownComparison } from "./-use-breakdown-comparisons";
import type { comparisonTree } from "./-breakdown-table-rows";
import { createChangeFormatter } from "../-history/yearly-history";
import { useTranslation } from "react-i18next";
import { useCallback, useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { moneyDivide, moneySum, toMoneyNumber } from "@/shared/money";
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

function buildChartData(
  nodes: PeriodBreakdownViewModel["drillState"]["currentNodes"],
  tree: ReturnType<typeof comparisonTree> | undefined,
  currencyFormatter: Intl.NumberFormat,
  percentageFormatter: Intl.NumberFormat,
  display?: ReportDisplay,
): PeriodBreakdownChartDatum[] {
  const change = createChangeFormatter(
    currencyFormatter,
    display?.overDuration,
  );
  const total = toMoneyNumber(moneySum(nodes.map((node) => node.amount)));
  return nodes.map((item) => {
    const percentage = total <= 0 ? 0 : (item.amount / total) * 100;
    const row = tree?.byId?.get(item.id);
    const unavailable = row?.value === null;
    const baseline = row?.baseline;
    const reference =
      baseline == null
        ? baseline
        : toMoneyNumber(moneyDivide(baseline, display?.divisor ?? 1));
    return {
      id: item.id,
      ...(row && {
        baseline: reference,
        baselineLabel:
          reference == null || baseline == null
            ? "—"
            : display
              ? display.comparisonDetail(currencyFormatter, reference, baseline)
              : currencyFormatter.format(reference),
        changeLabel:
          baseline == null || unavailable
            ? "—"
            : change(item.amount, baseline, display?.divisor),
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

  const display = useDisplay();
  const { tree, comparison } = args;
  const activeBreakdown =
    selectedBreakdown === "expense"
      ? overview.expenseBreakdown
      : overview.incomeBreakdown;

  const effectiveSelectedChartType = selectedChartType;
  const breakdownTitle =
    selectedBreakdown === "expense"
      ? t("reports:expensesBreakdown")
      : t("reports:incomeBreakdown");
  const breakdownTableExpandedGroupsStorageKey = `cashfolio:periodExpandedGroups:${accountBookId}:breakdown:${selectedBreakdown}`;
  const breakdownRootLabel =
    selectedBreakdown === "expense"
      ? t("reports:allExpenses")
      : t("reports:allIncome");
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

  const isTopLevel = drillState.clampedPath.length === 0;
  const breakdownSubtitle =
    selectedBreakdown === "expense"
      ? isTopLevel
        ? t("reports:expenseGroups")
        : t("reports:subExpenses")
      : isTopLevel
        ? t("reports:incomeGroups")
        : t("reports:subIncome");

  const chartData = useMemo(() => {
    const data = buildChartData(
      drillState.currentNodes,
      tree,
      currencyFormatter,
      percentageFormatter,
      display,
    );
    if (!display) return data;
    const metric = selectedBreakdown === "expense" ? "expenses" : "income";
    return data.map((item) => {
      const figure = display.amount(
        item.amount,
        overview.flowValuation?.[metric]?.[item.id],
      );
      return {
        ...item,
        originalAmount: item.amount,
        amount: figure.value === null ? 0 : figure.total / figure.divisor,
        amountTitle: display.caption,
        amountLabel: display.tooltip(figure),
        changeLabel:
          figure.value === null
            ? "—"
            : item.changeLabel && figure.issue
              ? item.changeLabel + " ⚠"
              : item.changeLabel,
      };
    });
  }, [
    display,
    overview,
    selectedBreakdown,
    drillState.currentNodes,
    tree,
    currencyFormatter,
    percentageFormatter,
  ]);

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
  const chartOptions = usePeriodBreakdownChartOptions({
    chartData,
    comparisonLabel: comparison?.values ? comparison.label : undefined,
    colors,
    onNodeDoubleClick: handleNodeDoubleClick,
  });

  const handleChartContainerDoubleClick = useMemo(() => {
    if (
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
  }, [chartData, handleNodeDoubleClick, comparison?.values]);

  const emptyBreakdownMessage =
    selectedBreakdown === "expense"
      ? t("reports:noExpenses")
      : t("reports:noIncome");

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
