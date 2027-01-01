import { Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { toUtcPlainDate, fromUtcPlainDate } from "@/shared/temporal-adapters";
import { formatRollingPeriodLabel } from "@/shared/reporting/period";
import { RoundedAmount } from "../-amount";
import { ActualAmount } from "./actual-amount";
import { AVERAGE_MONTHS } from "./monthly-history";
import type { historySummary } from "./summary";

export function MonthlyFigures({
  cutoff,
  selectedRange,
  showTrailing,
  summary,
  seriesLabel,
  currencyFormatter,
}: {
  cutoff: string;
  selectedRange?: string;
  showTrailing: boolean;
  summary: ReturnType<typeof historySummary>;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
}) {
  const { t } = useTranslation("reports");
  const end = toUtcPlainDate(new Date(cutoff))
    .add({ days: 1 })
    .with({ day: 1 });
  const range =
    "count" in summary && summary.count
      ? formatRollingPeriodLabel(
          fromUtcPlainDate(end.subtract({ months: summary.count })),
          fromUtcPlainDate(end.subtract({ days: 1 })),
          currencyFormatter.resolvedOptions().locale,
        )
      : undefined;
  return (
    <Group gap="xl" role="group" aria-label={seriesLabel} aria-live="polite">
      <div>
        <Text size="sm" c="dimmed">
          {"closingBalance" in summary
            ? t("reports:closingBalance")
            : t("reports:total")}
        </Text>
        {selectedRange && (
          <Text size="xs" c="dimmed">
            {selectedRange}
          </Text>
        )}
        <Text size="lg" fw={600}>
          <ActualAmount
            value={summary.closingBalance ?? summary.total}
            issue={summary.issue}
            format={currencyFormatter}
          />
        </Text>
      </div>
      {showTrailing && "count" in summary && (
        <div>
          <Text size="sm" c="dimmed">
            {summary.count === AVERAGE_MONTHS
              ? t("reports:monthlyAverageLastYear")
              : t("reports:monthlyAverage", { count: summary.count })}
          </Text>
          {range && (
            <Text size="xs" c="dimmed">
              {range}
            </Text>
          )}
          <Text size="lg" fw={600}>
            <RoundedAmount value={summary.average} format={currencyFormatter} />
          </Text>
        </div>
      )}
    </Group>
  );
}
