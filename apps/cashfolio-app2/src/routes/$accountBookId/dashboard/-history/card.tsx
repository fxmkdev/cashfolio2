import { LinesMenu, type Lines } from "./line-controls";
import { useTranslation } from "react-i18next";
import {
  ActionIcon,
  Box,
  FocusTrap,
  RemoveScroll,
  Tooltip,
  Button,
  Group,
  Card,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { CategoryPath, useCategoryNavigation } from "./category-navigation";
import type { HistoryNavigation } from "./point-navigation";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import { useLookbackSelection } from "./use-lookback";
import type { Selection } from "./use-lookback";
import type { useHistoryView } from "./use-history-view";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import {
  IconMaximize,
  IconMinimize,
  IconChartDots,
  IconX,
} from "@tabler/icons-react";
import { MetricEditor } from "./metric-editor";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import { useRef, useState } from "react";
import { HistoryPlaceholder, SummaryPlaceholder } from "./lookback-status";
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
  if (data?.metrics && !data.metrics.some((item) => item.available))
    return (
      <Stack gap="xs">
        {data.metrics.map(({ metric, option }, index) => (
          <Text key={index} size="sm">
            {option?.label ?? getHistoryMetricLabel(metric, t)} ·{" "}
            {t("seriesUnavailable")}
          </Text>
        ))}
      </Stack>
    );
  if (
    data !== null &&
    !data?.metrics &&
    props.view.metric === "cashFlow" &&
    !props.overview.hasCashAccounts
  ) {
    return <Text c="dimmed">{t("reports:noCashAccounts")}</Text>;
  }
  if (request.loading || request.error || data === null) {
    return (
      <>
        <SummaryPlaceholder loading={request.loading} />
        <HistoryPlaceholder
          request={request}
          yearly={yearly}
          explore={!!props.explore}
        />
      </>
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
        data.metrics?.map((item) => [item.metric, item.scope, item.available]),
        props.view.metric,
        props.breakdown,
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
  const { yearly, setYearly, pickerOptions, option, request, showFallback } =
    props.history;
  const { view, onPickerChange, selectedMetrics } = props.history;
  const [editing, setEditing] = useState(false);
  const compareButton = useRef<HTMLButtonElement>(null);
  function closeEditor() {
    setEditing(false);
    requestAnimationFrame(() =>
      compareButton.current?.focus({ preventScroll: true }),
    );
  }
  const { metric } = view;
  const { breakdown, path } = props.history;
  const category = metric === "expenses" || metric === "income";
  const { heading, selected, setSelected, show, keepVisibleRange } =
    useCategoryNavigation(props.history);
  const [lookback, setLookback] = useLookbackSelection(
    props.overview,
    props.navigation?.restore?.viewport ?? props.navigation?.restore?.lookback,
  );
  const host = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const clearPoint = useRef<(() => boolean) | null>(null);
  // Keep the card's place in the report while its contents fill the window.
  const [position, setPosition] = useState<{
    height: number;
    scrollY: number;
  }>();
  const expanded = position !== undefined;
  const expand = () => {
    if (host.current)
      setPosition({
        height: host.current.getBoundingClientRect().height,
        scrollY: window.scrollY,
      });
  };
  const restore = () => {
    setPosition(undefined);
    if (position)
      window.scrollTo({ top: position.scrollY, behavior: "instant" });
    toggle.current?.focus({ preventScroll: true });
  };
  const action = expanded ? t("historyRestore") : t("historyExpand");
  const Icon = expanded ? IconMinimize : IconMaximize;
  return (
    <div ref={host} style={{ height: position?.height }}>
      <RemoveScroll enabled={expanded} allowPinchZoom forwardProps>
        <div
          className={expanded ? styles.overlay : undefined}
          role={expanded ? "dialog" : undefined}
          aria-modal={expanded || undefined}
          aria-label={expanded ? t("history") : undefined}
          onKeyDown={(event) => {
            if (
              editing ||
              !expanded ||
              event.key !== "Escape" ||
              event.defaultPrevented
            )
              return;
            if (
              event.currentTarget.querySelector(
                '[aria-expanded="true"][aria-haspopup]',
              ) ||
              (event.target instanceof Element &&
                event.target.closest('[role="menu"]'))
            )
              return;
            event.stopPropagation();
            if (!clearPoint.current?.()) restore();
          }}
        >
          <FocusTrap active={expanded && !editing}>
            <Card
              component="section"
              data-report-section="history"
              className={styles.card}
              aria-label={
                yearly
                  ? t("reports:yearlyHistory")
                  : t("reports:monthlyHistory")
              }
              withBorder
              radius="md"
              p="md"
            >
              <Stack gap="xs" className={styles.content}>
                <div
                  className={styles.header}
                  data-pending={!request.data || undefined}
                >
                  <Title
                    ref={heading}
                    order={4}
                    tabIndex={-1}
                    data-history-heading
                  >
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
                  {!selectedMetrics && (
                    <>
                      {category && option?.kind !== "account" && (
                        <SegmentedControl
                          className={styles.mode}
                          aria-label={t("reports:historyDisplay")}
                          value={breakdown ? "breakdown" : "total"}
                          data={[
                            { label: t("reports:total"), value: "total" },
                            {
                              label: t("reports:historyBreakdown"),
                              value: "breakdown",
                            },
                          ]}
                          onChange={(value) =>
                            show(path, value === "breakdown")
                          }
                        />
                      )}
                      {props.history.lines && (
                        <LinesMenu lines={props.history.lines} />
                      )}
                      <Box className={styles.metric}>
                        <HistoryViewSelect
                          hideLabel
                          inDialog={expanded}
                          label={t("reports:metric")}
                          selectedMetric={metric}
                          scopeOptions={pickerOptions}
                          scopeSelection={{
                            [metric]: option?.value ?? "total",
                          }}
                          onViewChange={(next) => {
                            if (category && next.metric === metric)
                              keepVisibleRange.current?.();
                            onPickerChange(next);
                          }}
                        />
                      </Box>
                    </>
                  )}
                  <Group
                    gap={4}
                    ml={selectedMetrics ? "auto" : undefined}
                    className={styles.compare}
                  >
                    <Button
                      ref={compareButton}
                      variant="light"
                      size="compact-md"
                      leftSection={<IconChartDots size={17} />}
                      onClick={() => setEditing(true)}
                      disabled={!props.history.hasHistory && !selectedMetrics}
                    >
                      {selectedMetrics
                        ? t("editComparison")
                        : t("compareMetrics")}
                    </Button>
                    {selectedMetrics && (
                      <Tooltip label={t("stopComparing")}>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="lg"
                          aria-label={t("stopComparing")}
                          onClick={() => {
                            props.history.setMetrics(undefined);
                            compareButton.current?.focus();
                          }}
                        >
                          <IconX size={18} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </Group>
                  <Tooltip label={action}>
                    <ActionIcon
                      className={styles.expand}
                      ref={toggle}
                      data-autofocus={expanded || undefined}
                      aria-label={action}
                      variant="subtle"
                      color="gray"
                      size="lg"
                      onClick={expanded ? restore : expand}
                    >
                      <Icon size={19} />
                    </ActionIcon>
                  </Tooltip>
                </div>
                {editing && (
                  <MetricEditor
                    history={props.history}
                    hasCashAccounts={props.overview.hasCashAccounts}
                    close={closeEditor}
                  />
                )}
                {!selectedMetrics && (
                  <CategoryPath history={props.history} show={show} />
                )}
                {!selectedMetrics && showFallback && (
                  <Text role="status" c="dimmed" size="sm">
                    {t("reports:monthlyFallback")}
                  </Text>
                )}
                <HistoryContent
                  {...props}
                  keepVisibleRange={keepVisibleRange}
                  breakdown={!selectedMetrics && breakdown}
                  drill={(child) => show([...path, child], true)}
                  lookback={lookback}
                  setLookback={setLookback}
                  explore={
                    props.navigation && {
                      clearPoint,
                      point: [selected, setSelected],
                      open: (source, target) => {
                        if (expanded) setPosition(undefined);
                        props.navigation?.open(
                          {
                            ...source,
                            ...(expanded && { offset: null }),
                            view: {
                              ...source.view,
                              ...(view.categories && {
                                categories: view.categories,
                              }),
                            },
                          },
                          target,
                        );
                      },
                      discard: props.history.discardReturn,
                      option,
                      yearly,
                      pending: props.history.pendingReturn,
                      clearPendingReturn: props.history.clearPendingReturn,
                    }
                  }
                  lines={selectedMetrics ? undefined : props.history.lines}
                  comparison={
                    selectedMetrics ? undefined : props.history.comparison
                  }
                  view={view}
                  request={request}
                  yearly={yearly}
                  option={option}
                />
              </Stack>
            </Card>
          </FocusTrap>
        </div>
      </RemoveScroll>
    </div>
  );
}
