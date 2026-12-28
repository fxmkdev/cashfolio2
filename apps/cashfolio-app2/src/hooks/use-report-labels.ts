import { useBookNames } from "@/book-names-context";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAssetClasses } from "@/classification-context";
import { reportLabels } from "@/shared/reporting/report-labels";

export function useReportLabels() {
  const book = useBookNames();
  const classes = useAssetClasses();
  const { t } = useTranslation("reports");
  return useMemo(() => reportLabels(classes, t, book), [classes, t, book]);
}
