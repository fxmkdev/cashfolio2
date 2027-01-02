import {
  Button,
  CloseButton,
  Group,
  NativeSelect,
  Stack,
  Text,
} from "@mantine/core";
import {
  type Ref,
  useImperativeHandle,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import type { AgCartesianChartOptions } from "ag-charts-community";
import { useTranslation } from "react-i18next";
import { LookbackChart, type ChartLookback } from "./lookback-chart";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { interactiveOptions } from "./interactive-options";
import {
  resolveHistoryAccountDrillTarget,
  type HistoryAccountDrillTarget,
} from "@/shared/reporting/history-account-drilldown";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import type { ReportHistoryBatch } from "./monthly-history";
import type { HistoryRequestProps } from "./use-report-history";
import {
  historyPointChoices,
  type HistoryChoice,
  type HistoryNavigation,
  type HistoryReturn,
} from "./point-navigation";
import { CategoryLegend, type BreakdownDisplay } from "./category-legend";
import { formatHistoryActual } from "./summary";
import { ComparisonFigures, type ComparisonDisplay } from "./comparison-chart";

export type ExploreHistory = {
  clearPoint?: Ref<() => boolean>;
  point: [string, (value: string) => void];
  open: HistoryNavigation["open"];
  discard: HistoryNavigation["discard"];
  pending?: HistoryReturn;
  clearPendingReturn: () => void;
  option?: HistoryScopeOption;
  yearly: boolean;
  lookback?: HistoryReturn["lookback"];
  viewport?: HistoryReturn["viewport"];
  restoring?: boolean;
};

type PlotProps = Pick<HistoryRequestProps, "overview" | "locale"> & {
  explore?: ExploreHistory;
  range?: ChartLookback;
  categories?: BreakdownDisplay;
  display?: ComparisonDisplay;
  options: AgCartesianChartOptions;
  colors: DashboardChartThemeColors;
  points: ReportHistoryBatch["points"];
  metric: HistoryMetric;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
};

export function HistoryPlot(props: PlotProps) {
  const { explore, options } = props;
  if (!explore)
    return (
      <>
        <LookbackChart options={options} range={props.range} />
        {props.categories && (
          <CategoryLegend
            model={props.categories}
            currency={props.currencyFormatter}
          />
        )}
      </>
    );
  return <InteractivePlot {...props} explore={explore} />;
}

type InteractiveProps = PlotProps & { explore: ExploreHistory };

function usePointSelection({
  explore: {
    point: [selected, setSelected],
    pending: source,
    clearPendingReturn,
    option,
    yearly,
    discard,
    restoring,
  },
  points,
  metric,
  overview,
  locale,
  options,
  colors: { chartTextColor },
}: InteractiveProps) {
  const picker = useRef<HTMLSelectElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const select = useCallback(
    (value: string) => {
      if (value === selected) return;
      discard?.();
      setSelected(value);
    },
    [discard, selected, setSelected],
  );
  const scope = option?.value ?? "total";
  const choices = useMemo(
    () => historyPointChoices(points, overview, metric, locale),
    [points, overview, metric, locale],
  );
  const choice = choices.find((item) => item.value === selected);
  useLayoutEffect(() => {
    if (selected && !choice && !restoring) setSelected("");
  }, [selected, choice, restoring, setSelected]);
  const chart = useMemo(() => {
    if (!choices.length) return options;
    return interactiveOptions(
      options,
      choice?.value,
      chartTextColor,
      (value) => {
        if (!choices.some((item) => item.value === value)) return;
        select(value);
        picker.current?.focus({ preventScroll: true });
        requestAnimationFrame(() =>
          actions.current?.scrollIntoView({ block: "nearest" }),
        );
      },
    );
  }, [options, choices, choice, chartTextColor, select]);

  useLayoutEffect(() => {
    // Back may show cached data before revalidation replaces the picker.
    // Restore once per picker until the reader changes the view or point.
    if (!source || restoring || selected) return;
    if (
      source.view.metric !== metric ||
      source.view.scope !== scope ||
      source.yearly !== yearly
    )
      return clearPendingReturn();
    const choice = choices.find((item) => item.period === source.period);
    const element = picker.current;
    if (!choice || !element) return clearPendingReturn();
    setSelected(choice.value);
    element.focus({ preventScroll: true });
    if (source.offset === null) element.scrollIntoView({ block: "center" });
    else
      window.scrollBy(0, element.getBoundingClientRect().top - source.offset);
  }, [
    source,
    clearPendingReturn,
    choices,
    metric,
    scope,
    yearly,
    restoring,
    selected,
    setSelected,
  ]);

  function clear() {
    select("");
    picker.current?.focus();
  }
  return { picker, actions, chart, choices, choice, clear, select };
}

type PointActionsProps = {
  current: boolean;
  metric: HistoryMetric;
  option?: HistoryScopeOption;
  navigate: (target?: HistoryAccountDrillTarget) => void;
  clear: () => void;
};

function PointActions({
  current,
  metric,
  option,
  navigate,
  clear,
}: PointActionsProps) {
  const { t } = useTranslation(["reports", "navigation"]);
  const detail = resolveHistoryAccountDrillTarget({
    metric,
    scope: option?.value,
    options: option ? [option] : [],
  });
  return (
    <>
      {current ? (
        <Text size="sm" c="dimmed">
          {t("reports:currentPeriod")}
        </Text>
      ) : (
        <Button variant="light" onClick={() => navigate()}>
          {t("navigation:dashboard")}
        </Button>
      )}
      {detail && (
        <Button variant="light" onClick={() => navigate(detail)}>
          {detail.kind === "reconciliation"
            ? t("reports:reconciliation")
            : metric === "income" || metric === "expenses"
              ? t("reports:categoryLedger")
              : t("reports:accountLedger")}
        </Button>
      )}
      <CloseButton size="lg" aria-label={t("reports:close")} onClick={clear} />
    </>
  );
}

function PointStatus({
  choice,
  metric,
  seriesLabel,
  currencyFormatter,
}: Pick<PlotProps, "metric" | "seriesLabel" | "currencyFormatter"> & {
  choice?: HistoryChoice;
}) {
  const { t } = useTranslation("reports");
  return (
    <Text role="status" size="sm" mt={choice ? "xs" : 0}>
      {choice &&
        [
          seriesLabel,
          isAreaHistoryMetric(metric)
            ? `${choice.label} · ${t("reports:closingBalance")} (${choice.close})`
            : choice.label,
          ...(choice.overlap
            ? [[t("reports:historyReport"), choice.overlap].join(" · ")]
            : []),
          formatHistoryActual(
            choice.amount,
            choice.issue,
            currencyFormatter,
            t,
          ),
        ].join(" · ")}
    </Text>
  );
}

function InteractivePlot(props: InteractiveProps) {
  const {
    explore: { open, option, yearly },
    metric,
  } = props;
  const { t } = useTranslation("reports");
  const { picker, actions, chart, choices, choice, clear, select } =
    usePointSelection(props);
  useImperativeHandle(props.explore.clearPoint, () => () => {
    if (choice) clear();
    return !!choice;
  });
  function navigate(target?: HistoryAccountDrillTarget) {
    if (!choice || !picker.current) return;
    open(
      {
        view: { metric, scope: option?.value ?? "total" },
        ...(props.explore.lookback && { lookback: props.explore.lookback }),
        ...(props.explore.viewport && { viewport: props.explore.viewport }),
        yearly,
        period: choice.period,
        offset: picker.current.getBoundingClientRect().top,
      },
      target,
    );
  }
  return (
    <>
      <LookbackChart options={chart} range={props.range} />
      {props.categories && (
        <CategoryLegend
          model={props.categories}
          period={choice?.value}
          currency={props.currencyFormatter}
        />
      )}
      {choices.length > 0 && (
        <Stack
          ref={actions}
          gap={0}
          onKeyDown={(event) => {
            if (event.key === "Escape" && choice) {
              event.stopPropagation();
              clear();
            }
          }}
        >
          <Group gap="xs">
            <NativeSelect
              ref={picker}
              aria-label={t("reports:explorePeriod")}
              value={choice?.value ?? ""}
              onChange={(event) => select(event.currentTarget.value)}
              maw="100%"
            >
              <option value="">{t("reports:explorePeriod")}</option>
              {choices.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.overlap
                    ? [
                        item.label,
                        t("reports:historyReport"),
                        item.overlap,
                      ].join(" · ")
                    : item.label}
                </option>
              ))}
            </NativeSelect>
            {choice &&
              (props.display ? (
                <CloseButton
                  size="lg"
                  aria-label={t("reports:close")}
                  onClick={clear}
                />
              ) : (
                <PointActions
                  current={choice.current}
                  {...{ metric, option, navigate, clear }}
                />
              ))}
          </Group>
          {props.display ? (
            <div role="status">
              {choice && (
                <>
                  <Text size="sm" mt="xs">
                    {props.display.balance ? choice.close : choice.label}
                  </Text>
                  <ComparisonFigures
                    display={props.display}
                    point={props.points.find(
                      (p) => p.periodValue === choice.value,
                    )}
                  />
                </>
              )}
            </div>
          ) : (
            <PointStatus {...props} choice={choice} />
          )}
        </Stack>
      )}
    </>
  );
}
