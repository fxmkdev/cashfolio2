import { Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { PeriodHistoryPoint } from "@/server/period-history";
import type { HistoryMetric } from "@/shared/reporting/history-metric";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import type { Calendar } from "./chart-range";
import { historyPointIssue } from "./point-navigation";

// Gaps have neither a tooltip nor an Explore Period option. Group adjacent
// gaps to keep a long run of missing prices readable in a narrow card.
export function UnavailablePeriods({
  points,
  calendar,
  metric,
  locale,
}: {
  points: PeriodHistoryPoint[];
  calendar: Calendar;
  metric: HistoryMetric;
  locale: string;
}) {
  const { t } = useTranslation("reports");
  const labels: string[] = [];
  for (let i = 0; i < points.length; i++) {
    if (historyPointIssue(points[i], metric) !== "unavailable") continue;
    const first = i;
    while (
      i + 1 < points.length &&
      historyPointIssue(points[i + 1], metric) === "unavailable"
    )
      i++;
    const { from, to } = calendar.span(
      calendar.index(points[first].periodEndDate.slice(0, 10)),
      calendar.index(points[i].periodEndDate.slice(0, 10)),
    );
    labels.push(
      rangeLabel(calendar.unit, new Date(from), new Date(to), locale),
    );
  }
  if (!labels.length) return null;
  return (
    <Text size="sm" role="status">
      {t("valuationMissing")} · {new Intl.ListFormat(locale).format(labels)}
    </Text>
  );
}
