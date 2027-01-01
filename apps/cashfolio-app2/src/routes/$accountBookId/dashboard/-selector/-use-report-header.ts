import { useMemo } from "react";
import { useReportDisplay } from "../-display";
import type { ReportPageViewProps } from "../-page-view";
import { comparisonOptions } from "./-comparison-options";
import { useReportPageSessionState } from "./-page-session-state";
import { useReportPeriodFilterActionProps } from "./-period-filter-action-props";
import { displayRangeKey } from "./-show-as";
import { useReportPosition } from "./-use-report-position";

export function useReportHeader(
  {
    accountBookId,
    overview,
    selectedPeriodValue,
    onPeriodChange,
  }: Pick<
    ReportPageViewProps,
    "accountBookId" | "overview" | "selectedPeriodValue" | "onPeriodChange"
  >,
  currencyFormatter: Intl.NumberFormat,
) {
  const session = useReportPageSessionState(accountBookId);
  const rangeKey = displayRangeKey(overview);
  const display = useReportDisplay(
    overview,
    rangeKey && session.showAs[rangeKey],
    currencyFormatter,
  );
  const allowExtras =
    !overview.multiYear && display?.unit !== "monthlyAverage" && session.ready;
  // Only show a stored choice once this book's preferences are available.
  const requested = session.ready ? session.comparison : "off";
  const options = useMemo(
    () => comparisonOptions(overview, requested, allowExtras),
    [overview, requested, allowExtras],
  );
  const { shell, changePeriod, changeComparison, revealHistory } =
    useReportPosition(
      selectedPeriodValue,
      onPeriodChange,
      requested,
      session.setComparison,
    );
  const period = useReportPeriodFilterActionProps({
    overview,
    onPeriodChange: changePeriod,
  });
  return {
    shell,
    revealHistory,
    allowExtras,
    comparisonPaused: options.mode !== requested,
    header: {
      period,
      display,
      options,
      session: {
        ...session,
        comparison: options.mode,
        setComparison: changeComparison,
      },
    },
  };
}
