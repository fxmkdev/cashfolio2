import styles from "./card.module.css";
import { Button, Group, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { ConversionIssue } from "@/shared/reporting/period-display";
import { AmountButton } from "../-amount";
import { comparisonValues } from "../-summary-comparisons";
import { ActualAmount } from "./actual-amount";
import { createChangeFormatter } from "./yearly-history";
import type { useHistoryView } from "./use-history-view";
import type {
  HistoryRequestProps,
  useReportHistory,
} from "./use-report-history";

export type HistoryComparison = ReturnType<typeof useHistoryView>["comparison"];

export function HistoryRequestStatus({
  request: { loading, data, error, retry },
}: {
  request: ReturnType<typeof useReportHistory>;
}) {
  const { t } = useTranslation("reports");
  if (loading)
    return (
      <Text role="status" c="dimmed" size="sm">
        {t("reports:loadingComparison")}
      </Text>
    );
  const stale = data === null;
  if (!stale && !error) return null;
  return (
    <Group gap="sm">
      <Text role="alert" size="sm">
        {stale ? t("reports:comparisonStale") : error}
      </Text>
      <Button
        variant="light"
        onClick={stale ? () => window.location.reload() : retry}
      >
        {stale ? t("reports:reload") : t("reports:retry")}
      </Button>
    </Group>
  );
}

export function HistoryFigures({
  overview,
  metric,
  seriesLabel,
  currencyFormatter,
  current,
  issue,
  range,
  comparison,
}: {
  overview: HistoryRequestProps["overview"];
  metric: HistoryMetric;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
  current: number;
  issue?: ConversionIssue;
  range?: string;
  comparison?: HistoryComparison;
}) {
  const { t } = useTranslation("reports");
  const balance = isAreaHistoryMetric(metric);
  const locale = currencyFormatter.resolvedOptions().locale;
  const date = balance
    ? new Intl.DateTimeFormat(locale, {
        timeZone: "UTC",
        dateStyle: "medium",
      }).format(new Date(overview.periodDateRange.to))
    : range;
  const request = comparison?.request;
  const mode = comparison?.mode;
  const compared =
    mode &&
    request &&
    !request.loading &&
    !request.error &&
    request.data !== null
      ? comparisonValues(overview, mode, request.data?.points ?? [], locale, t)
      : undefined;
  const baseline = compared?.baseline(metric);
  const baselineIssue = compared?.baselineIssue(metric);
  const formatChange = createChangeFormatter(currencyFormatter);
  const label =
    mode === "previous"
      ? t("calendar:previousPeriod")
      : mode === "lastYear"
        ? t("reports:samePeriodLastYear")
        : mode === "average" && !balance
          ? t("reports:historicalAverage")
          : t("reports:historyComparison");
  const detail = balance
    ? compared?.closingDate
    : mode === "average" || baseline === null
      ? compared?.caption
      : compared?.ranges.at(-1);
  return (
    <>
      <Group
        gap="lg"
        className={styles.figures}
        align="flex-start"
        role="group"
        aria-label={seriesLabel}
        aria-live="polite"
      >
        <div>
          <Text size="sm" c="dimmed">
            {balance ? t("reports:closingBalance") : t("reports:total")}
          </Text>
          <Text size="lg" fw={600}>
            <ActualAmount
              format={currencyFormatter}
              value={current}
              issue={issue}
            />
          </Text>
          {date && (
            <Text size="xs" c="dimmed">
              {date}
            </Text>
          )}
        </div>
        {baseline !== undefined && (
          <div>
            <Text size="sm" c="dimmed">
              {label}
            </Text>
            <Text size="lg" fw={600}>
              {baseline === null ? (
                "—"
              ) : (
                <ActualAmount
                  format={currencyFormatter}
                  value={baseline}
                  issue={baselineIssue}
                />
              )}
            </Text>
            <Text size="xs" c="dimmed">
              {detail}
            </Text>
          </div>
        )}
        {baseline != null &&
          baselineIssue !== "unavailable" &&
          issue !== "unavailable" && (
            <div>
              <Text size="sm" c="dimmed">
                {t("reports:historyChange")}
              </Text>
              <Text size="lg" fw={600}>
                <AmountButton detail={formatChange(current, baseline)}>
                  {formatChange(current, baseline, 1, "rounded")}
                </AmountButton>
                {(issue || baselineIssue || compared?.incomplete) && " ⚠"}
              </Text>
            </div>
          )}
      </Group>
      {comparison?.scoped && (
        <HistoryRequestStatus request={comparison.request} />
      )}
      {comparison?.scoped && compared?.incomplete && (
        <Text c="orange" size="sm">
          {t("reports:partialComparison")}
        </Text>
      )}
    </>
  );
}
