import { useTranslation } from "react-i18next";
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
import { LocalizedChart } from "@/components/charts/localized-chart";
import { useCallback, useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import {
  historyMetricOptions,
  isHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import type { UserLocale } from "@/user-locale";
import type { ReportPageViewProps } from "../-page-view";
import {
  MONTHLY_CHART_HEIGHT,
  matchesReportHistory,
  monthlyHistoryOptions,
  type ReportHistoryBatch,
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
}) => Promise<ReportHistoryBatch>;

type HistoryProps = Pick<ReportPageViewProps, "accountBookId" | "overview"> & {
  metric: HistoryMetric;
  onChange: (metric: HistoryMetric) => void;
  loadHistory: LoadReportHistory;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
  locale: UserLocale;
};

function useMonthlyHistory({
  accountBookId,
  overview,
  locale,
  loadHistory,
}: HistoryProps) {
  const { t } = useTranslation("reports");

  const load = useCallback(
    async (signal: AbortSignal) => {
      const batch = await loadHistory({
        data: {
          accountBookId,
          locale,
          granularity: "month",
          ...reportHistoryWindow(overview),
        },
        signal,
        fetch: fetchWithResourceErrors,
      });
      return matchesReportHistory(overview, batch) ? batch.points : null;
    },
    [loadHistory, accountBookId, locale, overview],
  );
  return useGainLossRequest({
    enabled: true,
    scopeKey: `${accountBookId}:${overview.selectedYear}:${locale}`,
    refreshKey: overview,
    load,
    errorMessage: t("reports:monthlyFailed"),
  });
}

function HistoryContent(props: HistoryProps) {
  const { t } = useTranslation("reports");

  const { metric, colors, currencyFormatter, locale, overview } = props;
  const { data, error, loading, retry } = useMonthlyHistory(props);
  const options = useMemo(
    () =>
      data?.length
        ? monthlyHistoryOptions(
            {
              points: data,
              metric,
              colors,
              currencyFormatter,
              locale,
            },
            t,
          )
        : undefined,
    [t, data, metric, colors, currencyFormatter, locale],
  );

  if (data === null) {
    return (
      <Group>
        <Text role="alert">{t("reports:monthlyStale")}</Text>
        <Button variant="light" onClick={() => window.location.reload()}>
          {t("reports:reload")}
        </Button>
      </Group>
    );
  }
  if (metric === "cashFlow" && !overview.hasCashAccounts) {
    return <Text c="dimmed">{t("reports:noCashAccounts")}</Text>;
  }
  if (loading) {
    return (
      <Center h={MONTHLY_CHART_HEIGHT}>
        <Text role="status" c="dimmed">
          {t("reports:loadingMonthly")}
        </Text>
      </Center>
    );
  }
  if (error) {
    return (
      <Group>
        <Text role="alert">{error}</Text>
        <Button variant="light" onClick={retry}>
          {t("reports:retry")}
        </Button>
      </Group>
    );
  }
  return options ? (
    <LocalizedChart options={options} />
  ) : (
    <Text c="dimmed">{t("reports:emptyYear")}</Text>
  );
}

export function ReportHistoryCard(props: HistoryProps) {
  const { t } = useTranslation("reports");

  const { metric, onChange } = props;
  return (
    <Card
      component="section"
      aria-label={t("reports:monthlyHistory")}
      withBorder
      radius="md"
      p="md"
    >
      <Stack gap="sm">
        <Group justify="space-between">
          <Title order={4}>{t("reports:history")}</Title>
          <Select
            aria-label={t("reports:metric")}
            data={historyMetricOptions(t)}
            value={metric}
            allowDeselect={false}
            onChange={(value) => {
              if (isHistoryMetric(value)) onChange(value);
            }}
          />
        </Group>
        <HistoryContent {...props} />
      </Stack>
    </Card>
  );
}
