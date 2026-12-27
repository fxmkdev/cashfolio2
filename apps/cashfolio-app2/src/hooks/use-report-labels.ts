import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useAssetClasses } from "@/classification-context";
import { reportLabels } from "@/shared/reporting/report-labels";

export function useReportLabels() {
  const classes = useAssetClasses();
  const { t } = useTranslation("reports");
  return useMemo(() => reportLabels(classes, t), [classes, t]);
}
