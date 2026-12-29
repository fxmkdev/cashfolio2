import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { toUtcPlainDate } from "@/shared/temporal-adapters";
import { resourceMessage } from "@/components/dialogs/resource-message";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import type { getBreakdownAverages } from "@/server/period";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import type { ReportPageViewProps } from "../-page-view";
import type { BreakdownChartType, BreakdownType } from "./-breakdown-types";

type Batch = Awaited<ReturnType<typeof getBreakdownAverages>>;
export type BreakdownAverages = NonNullable<Batch["averages"]>;
export type CategoryAverages = BreakdownAverages["income"];
export type LoadBreakdownAverages = (args: {
  data: { accountBookId: string; period: string };
  signal: AbortSignal;
  fetch: typeof fetchWithResourceErrors;
}) => Promise<Batch>;

export function matchesBreakdownReport(
  overview: Pick<
    ReportPageViewProps["overview"],
    "bookRevision" | "referenceCurrency" | "periodDateRange"
  >,
  batch: Batch,
) {
  return (
    batch.bookRevision === overview.bookRevision &&
    batch.referenceCurrency === overview.referenceCurrency &&
    batch.periodDateRange.from === overview.periodDateRange.from &&
    batch.periodDateRange.to === overview.periodDateRange.to
  );
}

export function canCompareBreakdownBars(
  overview: Pick<
    ReportPageViewProps["overview"],
    "selectedGranularity" | "periodDateRange" | "minBookingDate" | "maxDate"
  >,
) {
  const { from, to } = overview.periodDateRange;
  const start = toUtcPlainDate(new Date(from));
  const end = toUtcPlainDate(new Date(to));
  if (from < overview.minBookingDate || start.day !== 1) return false;
  const closed = to < overview.maxDate;
  if (overview.selectedGranularity === "year") {
    // On January 1 the report clamps YTD to that day in every compared year.
    const firstDay = from === to && to === overview.maxDate;
    return start.month === 1 && start.year === end.year && (closed || firstDay);
  }
  const months = overview.selectedGranularity === "month" ? 1 : 12;
  return closed && start.add({ months }).equals(end.add({ days: 1 }));
}

export function useBreakdownAverages({
  accountBookId,
  overview,
  loadBreakdownAverages,
  session,
  hasComparisonRows,
}: Pick<
  ReportPageViewProps,
  "accountBookId" | "overview" | "loadBreakdownAverages"
> & {
  hasComparisonRows?: boolean;
  session: {
    selectedChartType: BreakdownChartType;
    selectedBreakdown: BreakdownType;
  };
}) {
  const { t } = useTranslation("reports");
  const { t: translateResource } = useTranslation("mutation");
  const visible =
    session.selectedBreakdown !== "cashFlow" &&
    (session.selectedChartType === "table" ||
      (canCompareBreakdownBars(overview) &&
        (hasComparisonRows ||
          (session.selectedBreakdown === "expense"
            ? overview.expenseBreakdown
            : overview.incomeBreakdown
          ).hierarchy.length > 0)));
  // Reuse the same snapshot across charts, tables and drill levels.
  const [opened, setOpened] = useState<typeof overview>();
  if (visible && opened !== overview) setOpened(overview);
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!loadBreakdownAverages) return null;
      const batch = await loadBreakdownAverages({
        data: { accountBookId, period: overview.selectedPeriodValue },
        signal,
        fetch: fetchWithResourceErrors,
      });
      return matchesBreakdownReport(overview, batch) ? batch : null;
    },
    [accountBookId, overview, loadBreakdownAverages],
  );
  const request = useGainLossRequest({
    enabled: !!loadBreakdownAverages && opened === overview,
    scopeKey: accountBookId,
    refreshKey: overview,
    load,
    errorMessage: (resource) =>
      resourceMessage(resource?.code, translateResource) ??
      t("reports:averagesFailed"),
  });
  return visible && loadBreakdownAverages
    ? { ...request, monthly: overview.selectedGranularity === "month" }
    : undefined;
}
