import { LinesMenu, type Lines } from "./line-controls";
import { useTranslation } from "react-i18next";
import {
  ActionIcon,
  Box,
  FocusTrap,
  RemoveScroll,
  Tooltip,
  Button,
  Card,
  Center,
  Group,
  Anchor,
  Breadcrumbs,
  SegmentedControl,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import type { HistoryNavigation } from "./point-navigation";
import { HistoryViewSelect } from "@/components/history/history-view-select";
import { useLookbackSelection } from "./use-lookback";
import type { Selection } from "./use-lookback";
import type { useHistoryView } from "./use-history-view";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import { IconMaximize, IconMinimize } from "@tabler/icons-react";
import { useRef, useState } from "react";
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
      <Center className={styles.chart}>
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
  const { yearly, setYearly, options, option, request, showFallback } =
    props.history;
  const { view, onChange } = props.history;
  const { metric } = view;
  const { breakdown, path, snapshot } = props.history;
  // Keep the chosen point through a drill, including while its chart remounts.
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState("");
  const pointKey = JSON.stringify([snapshot, yearly, metric]);
  const [previous, setPrevious] = useState({ view, pointKey });
  if (previous.pointKey !== pointKey || previous.view !== view) {
    setPrevious({ view, pointKey });
    if (
      previous.pointKey !== pointKey ||
      !view.categories ||
      props.history.pendingReturn
    )
      setSelected("");
  }
  const category = metric === "expenses" || metric === "income";
  function show(next: HistoryScopeOption[], split: boolean) {
    const current = next.at(-1);
    // The category button disappears on drill. Keep keyboard focus in History.
    if ((current?.value ?? "total") !== view.scope)
      heading.current?.focus({ preventScroll: true });
    onChange({
      metric,
      scope: current?.value ?? "total",
      categories: {
        path: next,
        snapshot,
        breakdown: split && current?.kind !== "account",
      },
    });
  }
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
            if (!expanded || event.key !== "Escape" || event.defaultPrevented)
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
          <FocusTrap active={expanded}>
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
                <div className={styles.header}>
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
                  {category && option?.kind !== "account" && request.data && (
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
                      onChange={(value) => show(path, value === "breakdown")}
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
                      scopeOptions={options}
                      scopeSelection={{ [metric]: option?.value ?? "total" }}
                      onViewChange={onChange}
                    />
                  </Box>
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
                {category && path.length > 0 && (
                  <Breadcrumbs styles={{ root: { flexWrap: "wrap" } }}>
                    <Anchor
                      component="button"
                      size="sm"
                      onClick={() => show([], true)}
                    >
                      {getHistoryMetricLabel(metric, t)}
                    </Anchor>
                    {path.map((node, index) =>
                      index === path.length - 1 ? (
                        <Text key={node.value} size="sm" fw={500}>
                          {node.treeLabel ?? node.label}
                        </Text>
                      ) : (
                        <Anchor
                          component="button"
                          key={node.value}
                          size="sm"
                          onClick={() => show(path.slice(0, index + 1), true)}
                        >
                          {node.treeLabel ?? node.label}
                        </Anchor>
                      ),
                    )}
                  </Breadcrumbs>
                )}
                {showFallback && (
                  <Text role="status" c="dimmed" size="sm">
                    {t("reports:monthlyFallback")}
                  </Text>
                )}
                <HistoryContent
                  {...props}
                  breakdown={breakdown}
                  cancelBreakdown={() => show(path, false)}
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
                  lines={props.history.lines}
                  comparison={props.history.comparison}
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
