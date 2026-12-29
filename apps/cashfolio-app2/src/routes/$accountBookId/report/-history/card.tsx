import type { ComparisonMode } from "../-selector/-page-session-state";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  Center,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { LocalizedChart } from "@/components/charts/localized-chart";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import { useEffect, useMemo, useState } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { useHistoryScopeLabels } from "@/hooks/use-report-labels";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
  type HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import {
  AVERAGE_MONTHS,
  MONTHLY_CHART_HEIGHT,
  reportHistoryOptions,
  type ReportHistoryBatch,
} from "./monthly-history";
import { historySummary } from "./summary";
import { priorWindows, yearlySummary } from "./yearly-history";
import { YearlyFigures } from "./yearly-figures";
import styles from "./card.module.css";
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

function HistoryChart({
  view: { metric },
  colors,
  currencyFormatter,
  locale,
  overview,
  points,
  earlierPoints,
  comparisons,
  option,
}: HistoryProps & {
  comparisons?: ReportHistoryBatch["points"];
  points: ReportHistoryBatch["points"];
  earlierPoints?: ReportHistoryBatch["points"];
  option?: HistoryScopeOption;
}) {
  const { t } = useTranslation("reports");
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
  const { summary, yearly, options } = useMemo(() => {
    const summary = historySummary(
      overview,
      points,
      metric,
      option,
      earlierPoints,
    );
    const yearly =
      comparisons &&
      yearlySummary(
        overview,
        metric,
        summary.closingBalance ?? summary.total,
        points[points.length - 1],
        comparisons,
        locale,
      );
    const chart = yearly ?? summary;
    const options = reportHistoryOptions(
      {
        points: yearly?.points ?? points,
        yearly: !!yearly,
        metric,
        average: "average" in chart ? chart.average : null,
        seriesLabel,
        colors,
        currencyFormatter,
        locale,
      },
      t,
    );
    return { summary, yearly, options };
  }, [
    overview,
    points,
    metric,
    option,
    earlierPoints,
    comparisons,
    locale,
    seriesLabel,
    colors,
    currencyFormatter,
    t,
  ]);
  return (
    <>
      {yearly ? (
        <YearlyFigures
          summary={yearly}
          seriesLabel={seriesLabel}
          currencyFormatter={currencyFormatter}
          balance={"closingBalance" in summary}
        />
      ) : (
        <HistoryFigures
          summary={summary}
          seriesLabel={seriesLabel}
          currencyFormatter={currencyFormatter}
        />
      )}
      <LocalizedChart options={options} />
    </>
  );
}

function HistoryContent({
  request,
  extra,
  yearly,
  ...props
}: HistoryProps & {
  request: ReturnType<typeof useReportHistory>;
  extra: ReturnType<typeof useReportHistory>;
  yearly: boolean;
  option?: HistoryScopeOption;
}) {
  const { t } = useTranslation("reports");
  const { data } = request;
  const active = data?.points.length ? extra : request;
  const { error, loading, retry } = active;
  if (active.data === null) {
    return (
      <Group>
        <Text role="alert">
          {yearly ? t("reports:yearlyStale") : t("reports:monthlyStale")}
        </Text>
        <Button variant="light" onClick={() => window.location.reload()}>
          {t("reports:reload")}
        </Button>
      </Group>
    );
  }
  if (props.view.metric === "cashFlow" && !props.overview.hasCashAccounts) {
    return <Text c="dimmed">{t("reports:noCashAccounts")}</Text>;
  }
  if (loading) {
    return (
      <Center h={MONTHLY_CHART_HEIGHT}>
        <Text role="status" c="dimmed">
          {yearly ? t("reports:loadingYearly") : t("reports:loadingMonthly")}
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
  if (!data?.points.length)
    return <Text c="dimmed">{t("reports:emptyYear")}</Text>;
  return (
    <HistoryChart
      {...props}
      points={data.points}
      earlierPoints={yearly ? undefined : extra.data?.points}
      comparisons={yearly ? (extra.data?.points ?? []) : undefined}
    />
  );
}

function HistoryFigures({
  summary,
  seriesLabel,
  currencyFormatter,
}: {
  summary: ReturnType<typeof historySummary>;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
}) {
  const { t } = useTranslation("reports");
  return (
    <Group gap="xl" role="group" aria-label={seriesLabel} aria-live="polite">
      <div>
        <Text size="sm" c="dimmed">
          {"closingBalance" in summary
            ? t("reports:closingBalance")
            : t("reports:total")}
        </Text>
        <Text size="lg" fw={600}>
          {currencyFormatter.format(summary.closingBalance ?? summary.total)}
        </Text>
      </div>
      {"count" in summary && (
        <div>
          <Text size="sm" c="dimmed">
            {summary.count === AVERAGE_MONTHS
              ? t("reports:monthlyAverageLastYear")
              : t("reports:monthlyAverage", { count: summary.count })}
          </Text>
          <Text size="lg" fw={600}>
            {summary.average === null
              ? "—"
              : currencyFormatter.format(summary.average)}
          </Text>
        </div>
      )}
    </Group>
  );
}

const emptyOptions: ReportHistoryBatch["scopeOptions"] = {
  cashFlow: [],
  income: [],
  expenses: [],
  netWorth: [],
  gainsLosses: [],
};
export function useHistoryView(
  props: HistoryProps,
  comparisonMode: ComparisonMode,
) {
  const { overview } = props;
  const monthly = overview.selectedGranularity === "month";
  const showHistory = !monthly && !!props.loadHistory;
  const [yearly, setYearly] = useState(false);
  if (!showHistory && yearly) setYearly(false);
  const {
    view: { metric, scope, resetForPeriod },
    onChange,
  } = props;
  const totals = useReportHistory(props, "report", undefined, showHistory);
  const average = useReportHistory(
    props,
    "average",
    undefined,
    showHistory && !yearly,
  );
  const options = useHistoryScopeLabels(
    totals.data?.scopeOptions ?? emptyOptions,
  );
  const selection =
    isHistoryScopedMetric(metric) && scope !== "total"
      ? { metric, scope }
      : undefined;
  const option =
    selection && options[selection.metric].find((item) => item.value === scope);
  // Yearly flow totals come from the report. Only scoped closing balances
  // need the selected period's monthly series while Yearly is open.
  const needsSeries = !!option && (!yearly || metric === "netWorth");
  const scoped = useReportHistory(props, "report", selection, needsSeries);
  const scopedAverage = useReportHistory(
    props,
    "average",
    selection,
    !yearly && !!option,
  );
  const request = needsSeries ? scoped : totals;
  const hasPrior = useMemo(() => priorWindows(overview).length > 0, [overview]);
  const needsYearly = yearly && showHistory && !!request.data?.points.length;
  // Only reuse a successful average. A failed or cancelled request for
  // twelve months must not block switching back to a single month.
  const [expanded, setExpanded] = useState<typeof overview>();
  const useSingleMonth =
    monthly && comparisonMode === "previous" && expanded !== overview;
  const bookComparison = useReportHistory(
    props,
    useSingleMonth ? "previousMonth" : "comparison",
    undefined,
    hasPrior && (comparisonMode !== "off" || (needsYearly && !option)),
  );
  if (expanded && (expanded !== overview || comparisonMode === "off"))
    setExpanded(undefined);
  else if (
    !expanded &&
    monthly &&
    comparisonMode === "average" &&
    bookComparison.data
  )
    setExpanded(overview);
  const scopedComparison = useReportHistory(
    props,
    "comparison",
    selection,
    hasPrior && needsYearly && !!option,
  );
  const comparison = option ? scopedComparison : bookComparison;
  // Bounded History batches can echo an absent scope. Check the period's
  // options before requesting it or showing its label.
  const missing = !!(totals.data && selection && !option);
  const period = props.overview.selectedPeriodValue;
  useEffect(() => {
    if (missing) onChange({ metric, scope: "total", resetForPeriod: period });
  }, [missing, metric, period, onChange]);
  return {
    showHistory,
    yearly,
    setYearly,
    bookComparison,
    options,
    option,
    request,
    extra: yearly ? comparison : option ? scopedAverage : average,
    showFallback: resetForPeriod === period,
  };
}

export function ReportHistoryCard(
  props: HistoryProps & { history: ReturnType<typeof useHistoryView> },
) {
  const { t } = useTranslation("reports");
  const { yearly, setYearly, options, option, request, extra, showFallback } =
    props.history;
  const {
    view: { metric },
    onChange,
  } = props;
  return (
    <Card
      component="section"
      className={styles.card}
      aria-label={
        yearly ? t("reports:yearlyHistory") : t("reports:monthlyHistory")
      }
      withBorder
      radius="md"
      p="md"
    >
      <Stack gap="sm">
        <Group justify="space-between">
          <Group gap="sm">
            <Title order={4}>{t("reports:history")}</Title>
            <SegmentedControl
              aria-label={t("reports:historyPeriod")}
              value={yearly ? "year" : "month"}
              data={[
                { label: t("reports:monthly"), value: "month" },
                { label: t("reports:yearly"), value: "year" },
              ]}
              onChange={(value) => setYearly(value === "year")}
            />
          </Group>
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
        {showFallback && (
          <Text role="status" c="dimmed" size="sm">
            {t("reports:monthlyFallback")}
          </Text>
        )}
        <HistoryContent
          {...props}
          request={request}
          extra={extra}
          yearly={yearly}
          option={option}
        />
      </Stack>
    </Card>
  );
}
