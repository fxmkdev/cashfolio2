import { RoundedAmount } from "../-amount";
import { ActualAmount } from "./actual-amount";
import { monthlySeries } from "./annual-history";
import { toUtcPlainDate, fromUtcPlainDate } from "@/shared/temporal-adapters";
import { formatRollingPeriodLabel } from "@/shared/reporting/period";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import { reportDates } from "../-display";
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
import { useMemo } from "react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { useHistoryView } from "./use-history-view";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import {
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
import { yearlySummary } from "./yearly-history";
import { AnnualChart } from "./annual-chart";
import { YearlyFigures } from "./yearly-figures";
import styles from "./card.module.css";
import type {
  useReportHistory,
  HistoryRequestProps,
} from "./use-report-history";

type HistoryProps = Pick<HistoryRequestProps, "overview" | "locale"> & {
  allowExtras: boolean;
  view: HistoryViewSelection;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
};

type ChartProps = HistoryProps & {
  comparisons?: ReportHistoryBatch["points"];
  points: ReportHistoryBatch["points"];
  earlierPoints?: ReportHistoryBatch["points"];
  option?: HistoryScopeOption;
};

function HistoryChart(props: ChartProps) {
  const {
    view: { metric },
    option,
  } = props;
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
  if (props.overview.multiYear)
    return (
      <AnnualChart
        overview={props.overview}
        points={props.points}
        colors={props.colors}
        currencyFormatter={props.currencyFormatter}
        locale={props.locale}
        metric={metric}
        scope={option?.value ?? "total"}
        seriesLabel={seriesLabel}
      />
    );
  return <ComparisonChart {...props} seriesLabel={seriesLabel} />;
}

function selectedMonthLabel(
  overview: HistoryProps["overview"],
  locale: HistoryProps["locale"],
) {
  if (overview.selectedGranularity !== "month") return undefined;
  const { from, to } = reportDates(
    overview.periodDateRange,
    overview.minBookingDate,
  );
  return rangeLabel("months", from, to, locale);
}

function ComparisonChart({
  overview,
  points,
  view: { metric },
  allowExtras,
  option,
  earlierPoints,
  comparisons,
  locale,
  seriesLabel,
  colors,
  currencyFormatter,
}: ChartProps & { seriesLabel: string }) {
  const { t } = useTranslation("reports");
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
        summary.issue,
      );
    const chart = yearly ?? summary;
    const options = reportHistoryOptions(
      {
        points: yearly?.points ?? points,
        yearly: !!yearly,
        singleMonth: overview.selectedGranularity === "month",
        metric,
        average: allowExtras && "average" in chart ? chart.average : null,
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
    allowExtras,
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
          showComparisons={allowExtras}
          summary={yearly}
          seriesLabel={seriesLabel}
          currencyFormatter={currencyFormatter}
          balance={"closingBalance" in summary}
        />
      ) : (
        <HistoryFigures
          showTrailing={allowExtras}
          cutoff={overview.periodDateRange.to}
          selectedRange={selectedMonthLabel(overview, locale)}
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
  const active =
    !props.overview.multiYear && data?.points.length ? extra : request;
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
    return (
      <Text c="dimmed">
        {props.overview.selectedGranularity === "month"
          ? t("reports:emptyMonth")
          : t("reports:emptyYear")}
      </Text>
    );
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

export function ReportHistoryCard(
  props: Omit<HistoryProps, "view" | "allowExtras"> & {
    history: ReturnType<typeof useHistoryView>;
  },
) {
  const { t } = useTranslation("reports");
  const {
    yearly: annual,
    setYearly,
    options,
    option,
    request,
    extra,
    showFallback,
  } = props.history;
  const yearly = annual && !monthlySeries(props.overview);
  const { view, onChange } = props.history;
  const { metric } = view;
  return (
    <Card
      component="section"
      data-report-section="history"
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
            {props.history.canCompareYears && (
              <SegmentedControl
                aria-label={t("reports:historyPeriod")}
                value={yearly ? "year" : "month"}
                data={[
                  { label: t("reports:monthly"), value: "month" },
                  { label: t("reports:yearly"), value: "year" },
                ]}
                onChange={(value) => setYearly(value === "year")}
              />
            )}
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
          allowExtras={props.history.allowExtras}
          view={view}
          request={request}
          extra={extra}
          yearly={yearly}
          option={option}
        />
      </Stack>
    </Card>
  );
}
