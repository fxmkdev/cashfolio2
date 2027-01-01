import { LinesMenu, type Lines } from "./line-controls";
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
import type { HistoryNavigation } from "./point-navigation";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import { useLookbackSelection } from "./use-lookback";
import type { Selection } from "./use-lookback";
import type { useHistoryView } from "./use-history-view";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import { MONTHLY_CHART_HEIGHT } from "./monthly-history";
import { HistoryChart, type HistoryProps } from "./history-chart";
import styles from "./card.module.css";
import type { useReportHistory } from "./use-report-history";

function HistoryContent({
  lines,
  request,
  yearly,
  ...props
}: HistoryProps & {
  lookback?: Selection;
  setLookback: (value: Selection) => void;
  lines: Lines;
  request: ReturnType<typeof useReportHistory>;
  yearly: boolean;
  option?: HistoryScopeOption;
}) {
  const { t } = useTranslation("reports");
  const { data } = request;
  const { error, loading, retry } = request;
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
  return (
    <HistoryChart
      key={JSON.stringify([
        props.view.metric,
        props.option?.value,
        yearly,
        props.overview.selectedPeriodValue,
        props.overview.periodDateRange,
        data.referenceCurrency,
        data.revision,
        props.locale,
        data.freshness?.userId,
        data.freshness?.utcDay,
        data.freshness?.publication,
      ])}
      base={data}
      yearly={yearly}
      lines={lines}
      {...props}
      points={data.points}
    />
  );
}

export function ReportHistoryCard(
  props: Omit<HistoryProps, "view" | "comparison" | "explore"> & {
    history: ReturnType<typeof useHistoryView>;
    navigation?: HistoryNavigation;
  },
) {
  const { t } = useTranslation("reports");
  const { yearly, setYearly, options, option, request, showFallback } =
    props.history;
  const { view, onChange } = props.history;
  const { metric } = view;
  const [lookback, setLookback] = useLookbackSelection(
    props.overview,
    props.navigation?.restore?.viewport ?? props.navigation?.restore?.lookback,
  );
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
            <SegmentedControl
              aria-label={t("reports:historyPeriod")}
              value={yearly ? "year" : "month"}
              data={[
                { label: t("reports:monthly"), value: "month" },
                { label: t("reports:yearly"), value: "year" },
              ]}
              onChange={(value) => {
                setYearly(value === "year");
              }}
            />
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
              pending: props.history.pendingReturn,
              clearPendingReturn: props.history.clearPendingReturn,
            }
          }
          lines={props.history.lines}
          comparison={props.history.comparison}
          view={view}
          request={request}
          yearly={yearly}
          option={option}
        />
      </Stack>
    </Card>
  );
}
