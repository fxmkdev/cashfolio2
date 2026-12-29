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
export type CategoryAverages = NonNullable<Batch["averages"]>["income"];
export type LoadBreakdownAverages = (args: {
  data: { accountBookId: string; period: string };
  signal: AbortSignal;
  fetch: typeof fetchWithResourceErrors;
}) => Promise<Batch>;

function matchesBreakdownReport(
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

export function isCompleteReportMonth(
  overview: Pick<
    ReportPageViewProps["overview"],
    "selectedGranularity" | "periodDateRange" | "minBookingDate" | "maxDate"
  >,
) {
  if (overview.selectedGranularity !== "month") return false;
  const { from, to } = overview.periodDateRange;
  const start = toUtcPlainDate(new Date(from));
  const end = toUtcPlainDate(new Date(to));
  return (
    start.day === 1 &&
    start.with({ day: start.daysInMonth }).equals(end) &&
    from >= overview.minBookingDate &&
    to < overview.maxDate
  );
}

export function useBreakdownAverages({
  accountBookId,
  overview,
  loadBreakdownAverages,
  session,
}: Pick<
  ReportPageViewProps,
  "accountBookId" | "overview" | "loadBreakdownAverages"
> & {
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
      (isCompleteReportMonth(overview) &&
        (session.selectedBreakdown === "expense"
          ? overview.expenseBreakdown
          : overview.incomeBreakdown
        ).hierarchy.length > 0));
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
  return visible && loadBreakdownAverages ? request : undefined;
}
