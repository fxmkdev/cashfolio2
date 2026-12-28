import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  Center,
  Group,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { LocalizedChart } from "@/components/charts/localized-chart";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import { useEffect, useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { useHistoryScopeLabels } from "@/hooks/use-report-labels";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
  type HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import {
  MONTHLY_CHART_HEIGHT,
  monthlyHistoryOptions,
  type ReportHistoryBatch,
} from "./monthly-history";
import { historySummary } from "./summary";
import {
  useReportHistory,
  type HistoryRequestProps,
} from "./use-report-history";

export type ReportHistoryView = HistoryViewSelection & {
  resetForPeriod?: string;
};

type HistoryProps = HistoryRequestProps & {
  view: ReportHistoryView;
  onChange: (selection: ReportHistoryView) => void;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
};

function HistoryContent({
  view: { metric },
  colors,
  currencyFormatter,
  locale,
  overview,
  request,
  option,
}: HistoryProps & {
  request: ReturnType<typeof useReportHistory>;
  option?: HistoryScopeOption;
}) {
  const { t } = useTranslation("reports");
  const { data, error, loading, retry } = request;
  const path = [getHistoryMetricLabel(metric, t)];
  if (option && metric === "gainsLosses") {
    path.push(
      option.grouping === "accountStructure"
        ? t("reports:structureGroup")
        : t("reports:classGroup"),
    );
  }
  if (option) path.push(option.label);
  const seriesLabel = path.join(" / ");
  const chart = useMemo(() => {
    if (!data?.points.length) return;
    return {
      options: monthlyHistoryOptions(
        {
          points: data.points,
          metric,
          seriesLabel,
          colors,
          currencyFormatter,
          locale,
        },
        t,
      ),
      summary: historySummary(overview, data.points, metric, option),
    };
  }, [
    data,
    metric,
    seriesLabel,
    colors,
    currencyFormatter,
    locale,
    t,
    overview,
    option,
  ]);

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
  if (!chart) return <Text c="dimmed">{t("reports:emptyYear")}</Text>;
  const { summary, options } = chart;
  return (
    <>
      <Stack gap={4} aria-live="polite">
        {option && (
          <Text fw={600} style={{ overflowWrap: "anywhere" }}>
            {seriesLabel}
          </Text>
        )}
        <Group gap="xl">
          <div>
            <Text size="sm" c="dimmed">
              {"closingBalance" in summary
                ? t("reports:closingBalance")
                : t("reports:total")}
            </Text>
            <Text size="lg" fw={600}>
              {currencyFormatter.format(
                summary.closingBalance ?? summary.total,
              )}
            </Text>
          </div>
          {"count" in summary && (
            <div>
              <Text size="sm" c="dimmed">
                {t("reports:monthlyAverage", { count: summary.count })}
              </Text>
              <Text size="lg" fw={600}>
                {summary.average === null
                  ? "—"
                  : currencyFormatter.format(summary.average)}
              </Text>
            </div>
          )}
        </Group>
      </Stack>
      <LocalizedChart options={options} />
    </>
  );
}

const emptyOptions: ReportHistoryBatch["scopeOptions"] = {
  cashFlow: [],
  income: [],
  expenses: [],
  netWorth: [],
  gainsLosses: [],
};
export function ReportHistoryCard(props: HistoryProps) {
  const { t } = useTranslation("reports");
  const {
    view: { metric, scope },
    onChange,
  } = props;
  const totals = useReportHistory(props);
  const options = useHistoryScopeLabels(
    totals.data?.scopeOptions ?? emptyOptions,
  );
  const selection =
    isHistoryScopedMetric(metric) && scope !== "total"
      ? { metric, scope }
      : undefined;
  const option =
    selection && options[selection.metric].find((item) => item.value === scope);
  const scoped = useReportHistory(props, selection, !!option);
  // Bounded History batches can echo an absent scope. Check the period's
  // options before requesting it or showing its label.
  const missing = !!(totals.data && selection && !option);
  const period = props.overview.selectedPeriodValue;
  useEffect(() => {
    if (missing) onChange({ metric, scope: "total", resetForPeriod: period });
  }, [missing, metric, period, onChange]);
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
          <Box w={{ base: "100%", sm: "20rem" }}>
            <HistoryViewSelect
              label={t("reports:metric")}
              selectedMetric={metric}
              scopeOptions={options}
              scopeSelection={{ [metric]: option?.value ?? "total" }}
              onViewChange={onChange}
            />
          </Box>
        </Group>
        {props.view.resetForPeriod === period && (
          <Text role="status" c="dimmed" size="sm">
            {t("reports:monthlyFallback")}
          </Text>
        )}
        <HistoryContent
          {...props}
          request={option ? scoped : totals}
          option={option}
        />
      </Stack>
    </Card>
  );
}
