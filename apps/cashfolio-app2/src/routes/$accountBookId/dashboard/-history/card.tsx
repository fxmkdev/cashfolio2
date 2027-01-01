import { historyLineModel, type HistoryLineModel } from "./line-series";
import { LinesMenu, LineStatus, type Lines } from "./line-controls";
import {
  HistoryFigures,
  HistoryRequestStatus,
  type HistoryComparison,
} from "./figures";
import { monthlySeries } from "./annual-history";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import { reportDates } from "../-display";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  Center,
  Group,
  VisuallyHidden,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { HistoryPlot, type ExploreHistory } from "./history-plot";
import type { HistoryNavigation } from "./point-navigation";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import { useMemo, useState } from "react";
import { useLookback } from "./use-lookback";
import type { Lookback } from "./chart-range";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { useHistoryView } from "./use-history-view";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import {
  type HistoryViewSelection,
  type HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import {
  MONTHLY_CHART_HEIGHT,
  reportHistoryOptions,
  type ReportHistoryBatch,
} from "./monthly-history";
import { historySummary } from "./summary";
import { yearlySummary } from "./yearly-history";
import { AnnualChart } from "./annual-chart";
import styles from "./card.module.css";
import type {
  useReportHistory,
  HistoryRequestProps,
} from "./use-report-history";

type HistoryProps = HistoryRequestProps & {
  explore?: ExploreHistory;
  comparison?: HistoryComparison;
  view: HistoryViewSelection;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
};

type ChartProps = HistoryProps & {
  base: ReportHistoryBatch;
  lookback?: Lookback;
  setLookback: (value: Lookback) => void;
  yearsReady: boolean;
  lines?: HistoryLineModel;
  comparisons?: ReportHistoryBatch["points"];
  points: ReportHistoryBatch["points"];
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
  const chart = props.overview.multiYear ? (
    <AnnualChart
      explore={props.explore}
      comparison={props.comparison}
      lines={props.lines}
      overview={props.overview}
      points={props.points}
      colors={props.colors}
      currencyFormatter={props.currencyFormatter}
      locale={props.locale}
      metric={metric}
      scope={option?.value ?? "total"}
      seriesLabel={seriesLabel}
    />
  ) : (
    <ComparisonChart {...props} seriesLabel={seriesLabel} />
  );
  return (
    <>
      {chart}
      {props.lines && (
        <VisuallyHidden aria-live="polite">
          {seriesLabel} · {props.lines.description}
        </VisuallyHidden>
      )}
    </>
  );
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

function ComparisonChart(props: ChartProps & { seriesLabel: string }) {
  const {
    lookback,
    setLookback,
    explore,
    overview,
    points,
    view: { metric },
    comparison,
    option,
    lines,
    comparisons,
    locale,
    seriesLabel,
    colors,
    currencyFormatter,
  } = props;
  const { t } = useTranslation("reports");
  const { summary, yearly } = useMemo(() => {
    const summary = historySummary(overview, points, metric, option);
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
    return { summary, yearly };
  }, [overview, points, metric, option, comparisons, locale]);
  const range = useLookback(
    props,
    yearly?.points ?? points,
    overview.selectedGranularity === "month" || (!!yearly && props.yearsReady),
    lookback,
  );
  const { visible, presets, target, shown, page, monthly } = range;
  const options = useMemo(
    () =>
      reportHistoryOptions(
        {
          points: visible,
          lines,
          yearly: !!yearly,
          singleMonth: overview.selectedGranularity === "month",
          metric,
          seriesLabel,
          colors,
          currencyFormatter,
          locale,
        },
        t,
      ),
    [
      overview,
      visible,
      metric,
      yearly,
      lines,
      locale,
      seriesLabel,
      colors,
      currencyFormatter,
      t,
    ],
  );
  return (
    <>
      <HistoryFigures
        overview={overview}
        metric={metric}
        comparison={comparison}
        seriesLabel={seriesLabel}
        currencyFormatter={currencyFormatter}
        current={summary.closingBalance ?? summary.total}
        issue={summary.issue}
        range={yearly?.range ?? selectedMonthLabel(overview, locale)}
      />
      {presets.length > 1 && (
        <Group gap={4} role="group" aria-label={t("historyRange")}>
          {presets.map(({ value, label, size }) => (
            <Button
              key={value}
              size="compact-sm"
              variant={size === target ? "light" : "subtle"}
              aria-pressed={size === target}
              onClick={() => {
                if (explore) {
                  explore.clearPendingReturn();
                  explore.discard?.();
                }
                setLookback(value);
              }}
            >
              {label}
            </Button>
          ))}
          {page.loading && (
            <Text size="sm" role="status">
              {monthly ? t("loadingMonthly") : t("loadingYearly")}
            </Text>
          )}
          {page.error && (
            <>
              <Text role="alert" size="sm">
                {page.error}
              </Text>
              <Button size="compact-sm" variant="light" onClick={page.retry}>
                {t("retry")}
              </Button>
            </>
          )}
          {page.data === null && (
            <>
              <Text role="alert" size="sm">
                {monthly ? t("monthlyStale") : t("yearlyStale")}
              </Text>
              <Button
                size="compact-sm"
                variant="light"
                onClick={() => window.location.reload()}
              >
                {t("reload")}
              </Button>
            </>
          )}
        </Group>
      )}
      <HistoryPlot
        {...{
          explore: explore && {
            ...explore,
            lookback: presets.find((p) => p.size === shown)?.value,
            restoring: target !== shown,
          },

          options,
          colors,
          overview,
          locale,
          currencyFormatter,
          metric,
          seriesLabel,
        }}
        points={visible}
      />
    </>
  );
}

function HistoryContent({
  lines,
  request,
  years,
  yearly,
  ...props
}: HistoryProps & {
  lookback?: Lookback;
  setLookback: (value: Lookback) => void;
  lines: Lines;
  request: ReturnType<typeof useReportHistory>;
  years?: ReturnType<typeof useReportHistory>;
  yearly: boolean;
  option?: HistoryScopeOption;
}) {
  const { t } = useTranslation("reports");
  const { data } = request;
  const { error, loading, retry } = request;
  const prior = lines?.rolling ? lines.prior : undefined;
  if (data === null) {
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
  const model =
    lines && (lines.rolling || lines.cumulative)
      ? historyLineModel(
          props.overview,
          props.view.metric,
          data.points,
          prior?.data?.points ?? [],
          {
            rolling: lines.rolling,
            cumulative: lines.cumulative,
            scope: props.option?.value ?? "total",
          },
          props.currencyFormatter,
          t,
        )
      : undefined;
  return (
    <>
      {years && years !== props.comparison?.request && (
        <HistoryRequestStatus request={years} />
      )}
      <LineStatus prior={prior} model={model} yearly={yearly} />
      <HistoryChart
        key={JSON.stringify([
          props.view.metric,
          props.option?.value,
          yearly,
          props.overview.selectedPeriodValue,
          data.revision,
          props.locale,
          data.freshness?.userId,
          data.freshness?.utcDay,
          data.freshness?.publication,
          !!years?.data,
        ])}
        base={data}
        yearsReady={!!years?.data}
        lines={model}
        {...props}
        points={data.points}
        comparisons={years ? (years.data?.points ?? []) : undefined}
      />
    </>
  );
}

export function ReportHistoryCard(
  props: Omit<HistoryProps, "view" | "comparison" | "explore"> & {
    history: ReturnType<typeof useHistoryView>;
    navigation?: HistoryNavigation;
  },
) {
  const { t } = useTranslation("reports");
  const {
    yearly: annual,
    setYearly,
    options,
    option,
    request,
    years,
    showFallback,
  } = props.history;
  const yearly = annual && !monthlySeries(props.overview);
  const { view, onChange } = props.history;
  const { metric } = view;
  const [lookback, setLookback] = useState(props.navigation?.restore?.lookback);
  const { selectedPeriodValue, periodDateRange } = props.overview;
  const period = JSON.stringify([
    selectedPeriodValue,
    periodDateRange.from,
    periodDateRange.to,
  ]);
  const [previousPeriod, setPreviousPeriod] = useState(period);
  if (previousPeriod !== period) {
    setPreviousPeriod(period);
    setLookback(undefined);
  }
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
            <Title order={4} tabIndex={-1} data-history-heading>
              {t("reports:history")}
            </Title>
            {props.history.canCompareYears && (
              <SegmentedControl
                aria-label={t("reports:historyPeriod")}
                value={yearly ? "year" : "month"}
                data={[
                  { label: t("reports:monthly"), value: "month" },
                  { label: t("reports:yearly"), value: "year" },
                ]}
                onChange={(value) => {
                  setLookback(undefined);
                  setYearly(value === "year");
                }}
              />
            )}
            {props.history.lines && <LinesMenu lines={props.history.lines} />}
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
          lookback={lookback}
          setLookback={setLookback}
          explore={
            props.navigation && {
              open: props.navigation.open,
              discard: props.history.discardReturn,
              option,
              yearly,
              // Keep Back pending until prior years arrive, including after Retry.
              pending:
                years?.loading || years?.error
                  ? undefined
                  : props.history.pendingReturn,
              clearPendingReturn: props.history.clearPendingReturn,
            }
          }
          lines={props.history.lines}
          comparison={props.history.comparison}
          view={view}
          request={request}
          years={years}
          yearly={yearly}
          option={option}
        />
      </Stack>
    </Card>
  );
}
