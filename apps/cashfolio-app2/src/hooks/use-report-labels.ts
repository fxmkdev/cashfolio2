import { useBookNames } from "@/book-names-context";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAssetClasses } from "@/classification-context";
import { reportLabels } from "@/shared/reporting/report-labels";
import type { PeriodHistoryResponse } from "@/server/period-history";

export function useReportLabels() {
  const book = useBookNames();
  const classes = useAssetClasses();
  const { t } = useTranslation("reports");
  return useMemo(() => reportLabels(classes, t, book), [classes, t, book]);
}

export function useHistoryScopeLabels(
  options: PeriodHistoryResponse["scopeOptions"],
) {
  const labels = useReportLabels();
  return useMemo(
    () => ({
      ...options,
      income: labels.history(options.income),
      expenses: labels.history(options.expenses),
      gainsLosses: labels.history(options.gainsLosses),
      cashFlow: labels.history(options.cashFlow),
      netWorth: labels.history(options.netWorth),
    }),
    [options, labels],
  );
}
