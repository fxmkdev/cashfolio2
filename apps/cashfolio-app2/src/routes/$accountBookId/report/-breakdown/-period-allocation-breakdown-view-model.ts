import { reportAmount } from "../-amount-format";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import {
  useCallback,
  useMemo,
  useRef,
  type MouseEventHandler,
  type MouseEvent,
} from "react";
import { getReportNodeLabel } from "./-account-label";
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
} from "./-breakdown-chart-options";
import { useAllocationChartOptions } from "./-allocation-chart-options";
import { simplifyAllocationDonut } from "./-allocation-donut-data";
import { getAllocationOtherAction } from "./-allocation-other-actions";
import { useAllocationOtherDetails } from "./-use-allocation-other-details";
import type {
  AllocationBreakdownType,
  AllocationChartType,
} from "./-breakdown-types";

type PeriodOverview = Awaited<ReturnType<typeof getPeriodOverview>>;

type DrillPathByAllocationBreakdown = Record<AllocationBreakdownType, string[]>;
type DrillPathByAllocationBreakdownUpdater =
  | DrillPathByAllocationBreakdown
  | ((
      previousValue: DrillPathByAllocationBreakdown,
    ) => DrillPathByAllocationBreakdown);

function getAllocationPartialDataNotes(count: number, t: TFunction<string>) {
  return count ? t("reports:skippedAccounts", { count }) : "";
}

export type PeriodAllocationBreakdownViewModel = {
  activeAllocationBreakdown: PeriodOverview["accountBreakdownsByGrouping"]["accountStructure"]["assetBreakdown"];
  allocationBreakdownTitle: string;
  allocationTableExpandedGroupsStorageKey: string;
  allocationBreakdownSubtitle: string;
  allocationDrillState: ReturnType<typeof getBreakdownDrillState>;
  hasAllocationBreakdownAmountDiscrepancy: boolean;
  hasAllocationBreakdown: boolean;
  emptyAllocationBreakdownMessage: string;
  currentAllocationLevelTotalAmount: number;
  totalAllocationAmountLabel: string;
  allocationChartOptions: ReturnType<typeof useAllocationChartOptions>;
  otherRows: PeriodBreakdownChartDatum[];
  otherSubtotal: PeriodBreakdownChartDatum | undefined;
  isOtherDetailsOpen: boolean;
  openOtherDetails: () => void;
  closeOtherDetails: () => void;
  onOtherRowOpen: (datum: PeriodBreakdownChartDatum) => void;
  updateSelectedAllocationBreakdownPath: (nextPath: string[]) => void;
  handleAllocationChartContainerDoubleClick: MouseEventHandler<HTMLDivElement> | null;
  hasAllocationPartialData: boolean;
  allocationPartialDataNotes: string;
};

export function usePeriodAllocationBreakdownViewModel(args: {
  accountBookId: string;
  grouping: ReportingGrouping;
  overview: PeriodOverview;
  selectedAllocationBreakdown: AllocationBreakdownType;
  selectedAllocationChartType: AllocationChartType;
  drillPathByAllocationBreakdown: DrillPathByAllocationBreakdown;
  setDrillPathByAllocationBreakdown: (
    nextValue: DrillPathByAllocationBreakdownUpdater,
  ) => void;
  currencyFormatter: Intl.NumberFormat;
  percentageFormatter: Intl.NumberFormat;
  colors: DashboardChartThemeColors;
  onBreakdownAccountDoubleClick: (accountId: string) => void;
}): PeriodAllocationBreakdownViewModel {
  const { t } = useTranslation("reports");

  const {
    accountBookId,
    grouping,
    overview,
    selectedAllocationBreakdown,
    selectedAllocationChartType,
    drillPathByAllocationBreakdown,
    setDrillPathByAllocationBreakdown,
    currencyFormatter,
    percentageFormatter,
    colors,
    onBreakdownAccountDoubleClick,
  } = args;

  const accountBreakdowns = overview.accountBreakdownsByGrouping[grouping];
  const activeAllocationBreakdown =
    selectedAllocationBreakdown === "asset"
      ? accountBreakdowns.assetBreakdown
      : accountBreakdowns.liabilityBreakdown;

  const allocationBreakdownTitle =
    selectedAllocationBreakdown === "asset"
      ? t("reports:assetsAllocation")
      : t("reports:liabilitiesAllocation");
  const allocationTableExpandedGroupsStorageKey = `cashfolio:periodExpandedGroups:${accountBookId}:allocation:${selectedAllocationBreakdown}:${grouping}`;
  const allocationBreakdownRootLabel =
    selectedAllocationBreakdown === "asset"
      ? t("reports:allAssets")
      : t("reports:allLiabilities");

  const allocationDrillState = useMemo(
    () =>
      getBreakdownDrillState({
        hierarchy: activeAllocationBreakdown.hierarchy,
        path: drillPathByAllocationBreakdown[selectedAllocationBreakdown],
        rootLabel: allocationBreakdownRootLabel,
      }),
    [
      activeAllocationBreakdown.hierarchy,
      allocationBreakdownRootLabel,
      drillPathByAllocationBreakdown,
      selectedAllocationBreakdown,
    ],
  );

  const allocationBreakdownSubtitle = useMemo(() => {
    const isTopLevel = allocationDrillState.clampedPath.length === 0;
    const groupLevelLabel =
      selectedAllocationBreakdown === "asset"
        ? t("reports:assetGroups")
        : t("reports:liabilityGroups");

    return isTopLevel
      ? t("reports:topGroups", { groups: groupLevelLabel })
      : t("reports:subGroups", { groups: groupLevelLabel });
  }, [t, allocationDrillState.clampedPath.length, selectedAllocationBreakdown]);

  const currentAllocationLevelTotalAmount = useMemo(
    () =>
      allocationDrillState.clampedPath.length === 0
        ? activeAllocationBreakdown.totalAmount
        : allocationDrillState.currentPathNodes.at(-1)!.amount,
    [allocationDrillState, activeAllocationBreakdown.totalAmount],
  );

  const allocationChartData = useMemo<PeriodBreakdownChartDatum[]>(
    () =>
      allocationDrillState.currentNodes.map((item) => {
        const percentage =
          currentAllocationLevelTotalAmount <= 0
            ? 0
            : (item.amount / currentAllocationLevelTotalAmount) * 100;

        return {
          id: item.id,
          label: getReportNodeLabel(item),
          kind: item.kind,
          amount: item.amount,
          percentage,
          isDrillable: isBreakdownNodeDrillable(item),
          amountLabel: currencyFormatter.format(item.amount),
          percentageLabel: `${percentageFormatter.format(percentage)}%`,
        };
      }),
    [
      allocationDrillState.currentNodes,
      currencyFormatter,
      currentAllocationLevelTotalAmount,
      percentageFormatter,
    ],
  );

  const totalAllocationAmountLabel = useMemo(
    () =>
      reportAmount(
        currencyFormatter,
        currentAllocationLevelTotalAmount,
        "chart",
      ),
    [currentAllocationLevelTotalAmount, currencyFormatter],
  );

  const { chartData: donutData, otherRows } = useMemo(
    () =>
      simplifyAllocationDonut(
        allocationChartData,
        currencyFormatter,
        percentageFormatter,
        t,
      ),
    [t, allocationChartData, currencyFormatter, percentageFormatter],
  );
  const otherSubtotal = donutData.find((datum) => datum.kind === "other");
  const otherContext = JSON.stringify([
    accountBookId,
    overview.selectedPeriodValue,
    grouping,
    selectedAllocationBreakdown,
    selectedAllocationChartType,
    allocationDrillState.clampedPath,
    allocationChartData,
  ]);
  const {
    opened: isOtherDetailsOpen,
    open: openOtherDetails,
    close: closeOtherDetails,
  } = useAllocationOtherDetails(otherContext);

  const hasAllocationBreakdown = allocationChartData.length > 0;
  const currentAllocationBreakdownNodeId =
    allocationDrillState.currentPathNodes[
      allocationDrillState.currentPathNodes.length - 1
    ]?.id ?? null;

  const hasAllocationBreakdownAmountDiscrepancy = useMemo(() => {
    if (currentAllocationBreakdownNodeId == null) {
      return activeAllocationBreakdown.hasHiddenAmountDiscrepancy;
    }

    return activeAllocationBreakdown.hiddenAmountDiscrepancyNodeIds.includes(
      currentAllocationBreakdownNodeId,
    );
  }, [
    activeAllocationBreakdown.hasHiddenAmountDiscrepancy,
    activeAllocationBreakdown.hiddenAmountDiscrepancyNodeIds,
    currentAllocationBreakdownNodeId,
  ]);

  const updateSelectedAllocationBreakdownPath = useCallback(
    (nextPath: string[]) => {
      setDrillPathByAllocationBreakdown(
        (previousDrillPathByAllocationBreakdown) => ({
          ...previousDrillPathByAllocationBreakdown,
          [selectedAllocationBreakdown]: nextPath,
        }),
      );
    },
    [selectedAllocationBreakdown, setDrillPathByAllocationBreakdown],
  );

  const handledDoubleClicks = useRef(new WeakSet<Event>());
  const handleAllocationNodeDoubleClick = useCallback(
    (datum: PeriodBreakdownNodeDatum, event: Event) => {
      if (handledDoubleClicks.current.has(event)) return;
      handledDoubleClicks.current.add(event);
      if (datum.kind === "other") {
        openOtherDetails();
        return;
      }
      if (datum.kind === "group") {
        if (
          !datum.isDrillable ||
          allocationDrillState.clampedPath.includes(datum.id)
        ) {
          return;
        }

        updateSelectedAllocationBreakdownPath([
          ...allocationDrillState.clampedPath,
          datum.id,
        ]);
        return;
      }

      const accountId = parseBreakdownAccountId(datum.id);
      if (!accountId) {
        return;
      }

      onBreakdownAccountDoubleClick(accountId);
    },
    [
      allocationDrillState.clampedPath,
      onBreakdownAccountDoubleClick,
      openOtherDetails,
      updateSelectedAllocationBreakdownPath,
    ],
  );

  const allocationChartOptions = useAllocationChartOptions({
    chartData: donutData,
    colors,
    totalAmountLabel: totalAllocationAmountLabel,
    onNodeDoubleClick: handleAllocationNodeDoubleClick,
  });
  const onOtherRowOpen = useCallback(
    (datum: PeriodBreakdownChartDatum) => {
      if (!getAllocationOtherAction(datum, t)) return;
      closeOtherDetails();
      handleAllocationNodeDoubleClick(datum, new Event("dblclick"));
    },
    [t, closeOtherDetails, handleAllocationNodeDoubleClick],
  );
  const handleAllocationChartContainerDoubleClick = useMemo(() => {
    if (allocationChartData.length !== 1) {
      return null;
    }

    return (event: MouseEvent<HTMLDivElement>) => {
      const onlyNode = allocationChartData[0];
      if (onlyNode) {
        handleAllocationNodeDoubleClick(onlyNode, event.nativeEvent);
      }
    };
  }, [allocationChartData, handleAllocationNodeDoubleClick]);

  const hasAllocationPartialData =
    activeAllocationBreakdown.skippedMissingReferenceBalanceCount > 0;

  const allocationPartialDataNotes = getAllocationPartialDataNotes(
    activeAllocationBreakdown.skippedMissingReferenceBalanceCount,
    t,
  );

  const emptyAllocationBreakdownMessage =
    selectedAllocationBreakdown === "asset"
      ? t("reports:noAssets")
      : t("reports:noLiabilities");

  return {
    activeAllocationBreakdown,
    allocationBreakdownTitle,
    allocationTableExpandedGroupsStorageKey,
    allocationBreakdownSubtitle,
    allocationDrillState,
    hasAllocationBreakdownAmountDiscrepancy,
    hasAllocationBreakdown,
    emptyAllocationBreakdownMessage,
    currentAllocationLevelTotalAmount,
    totalAllocationAmountLabel,
    allocationChartOptions,
    otherRows,
    otherSubtotal,
    isOtherDetailsOpen:
      isOtherDetailsOpen &&
      selectedAllocationChartType === "donut" &&
      otherRows.length > 0,
    openOtherDetails,
    closeOtherDetails,
    onOtherRowOpen,
    updateSelectedAllocationBreakdownPath,
    handleAllocationChartContainerDoubleClick,
    hasAllocationPartialData,
    allocationPartialDataNotes,
  };
}
