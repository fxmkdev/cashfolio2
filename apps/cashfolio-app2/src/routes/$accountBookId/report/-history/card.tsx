import {
  Button,
  Card,
  Center,
  Group,
  Select,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { AgCharts } from "ag-charts-react";
import { useCallback, useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import type { PeriodHistoryPoint } from "@/server/period-history";
import {
  HISTORY_METRIC_OPTIONS,
  isHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import type { UserLocale } from "@/user-locale";
import type { ReportPageViewProps } from "../-page-view";
import {
  MONTHLY_CHART_HEIGHT,
  monthlyHistoryOptions,
  reportHistoryWindow,
} from "./monthly-history";

export type LoadReportHistory = (args: {
  data: {
    accountBookId: string;
    locale: UserLocale;
    granularity: "month";
    pageSize: number;
    before?: string;
  };
  signal: AbortSignal;
  fetch: typeof fetchWithResourceErrors;
}) => Promise<{ points: PeriodHistoryPoint[] }>;

export function ReportHistoryCard({
  accountBookId,
  overview,
  metric,
  onChange,
  loadHistory,
  colors,
  currencyFormatter,
  locale,
}: Pick<ReportPageViewProps, "accountBookId" | "overview"> & {
  metric: HistoryMetric;
  onChange: (metric: HistoryMetric) => void;
  loadHistory: LoadReportHistory;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
  locale: UserLocale;
}) {
  const { selectedYear, hasCashAccounts } = overview;
  const load = useCallback(
    (signal: AbortSignal) =>
      loadHistory({
        data: {
          accountBookId,
          locale,
          granularity: "month",
          ...reportHistoryWindow(overview),
        },
        signal,
        fetch: fetchWithResourceErrors,
      }),
    [loadHistory, accountBookId, locale, overview],
  );
  const { data, error, loading, retry } = useGainLossRequest({
    enabled: true,
    scopeKey: `${accountBookId}:${selectedYear}:${locale}`,
    refreshKey: overview,
    load,
    errorMessage: "Monthly history could not be loaded.",
  });
  const options = useMemo(
    () =>
      data?.points.length
        ? monthlyHistoryOptions({
            points: data.points,
            metric,
            colors,
            currencyFormatter,
            locale,
          })
        : undefined,
    [data, metric, colors, currencyFormatter, locale],
  );
  return (
    <Card
      component="section"
      aria-label="Monthly History"
      withBorder
      radius="md"
      p="md"
    >
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4}>History</Title>
          <Select
            aria-label="History Metric"
            data={HISTORY_METRIC_OPTIONS}
            value={metric}
            allowDeselect={false}
            onChange={(value) => {
              if (isHistoryMetric(value)) onChange(value);
            }}
          />
        </Group>
        {metric === "cashFlow" && !hasCashAccounts ? (
          <Text c="dimmed">
            No accounts are included in cash flow for this account book.
          </Text>
        ) : loading ? (
          <Center h={MONTHLY_CHART_HEIGHT}>
            <Text role="status" c="dimmed">
              Loading monthly history…
            </Text>
          </Center>
        ) : error ? (
          <Group>
            <Text role="alert">{error}</Text>
            <Button variant="light" onClick={retry}>
              Retry
            </Button>
          </Group>
        ) : options ? (
          <AgCharts options={options} />
        ) : (
          <Text c="dimmed">No history is available for this year.</Text>
        )}
      </Stack>
    </Card>
  );
}
