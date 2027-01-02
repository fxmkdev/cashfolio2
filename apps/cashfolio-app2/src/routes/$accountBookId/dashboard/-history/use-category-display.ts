import { useMantineTheme } from "@mantine/core";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useReportLabels } from "@/hooks/use-report-labels";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import type { PeriodHistoryPoint } from "@/server/period-history";
import { categoryModel, type CategorySeries } from "./category-series";
import type { BreakdownDisplay } from "./category-legend";

export function useCategoryDisplay(
  visible: PeriodHistoryPoint[],
  drill?: BreakdownDisplay["drill"],
) {
  const { t } = useTranslation("reports");
  const theme = useMantineTheme();
  const labels = useReportLabels();
  const [retained, setRetained] = useState<CategorySeries[]>([]);
  const breakdown = !!drill;
  const grouped = useMemo(
    () =>
      breakdown && visible.length
        ? categoryModel(visible, retained)
        : undefined,
    [visible, retained, breakdown],
  );
  const categories = useMemo(() => {
    if (!grouped || !drill) return;
    return {
      ...grouped,
      drill,
      label: (child?: HistoryScopeOption) =>
        child
          ? labels.labelFor(child.value, child.treeLabel ?? child.label)
          : t("reports:other"),
      colors: [
        theme.colors.blue[6],
        theme.colors.teal[6],
        theme.colors.grape[5],
        theme.colors.orange[5],
        theme.colors.gray[5],
      ],
    };
  }, [grouped, drill, theme, labels, t]);
  if (
    categories &&
    categories.series.some(
      (s, i) => s.option?.value !== retained[i]?.option?.value,
    )
  )
    setRetained(categories.series);

  return categories;
}
