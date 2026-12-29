import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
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
    session.selectedChartType === "table" &&
    session.selectedBreakdown !== "cashFlow";
  // Keep the same request alive across both tables and temporary chart switches.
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
