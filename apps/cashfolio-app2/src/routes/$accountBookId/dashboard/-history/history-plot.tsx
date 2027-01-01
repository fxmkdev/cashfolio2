import {
  Button,
  CloseButton,
  Group,
  NativeSelect,
  Stack,
  Text,
} from "@mantine/core";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { AgCartesianChartOptions } from "ag-charts-community";
import { useTranslation } from "react-i18next";
import { LocalizedChart } from "@/components/charts/localized-chart";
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
import { formatHistoryActual } from "./summary";

export type ExploreHistory = {
  open: HistoryNavigation["open"];
  pending: RefObject<HistoryReturn | undefined>;
  option?: HistoryScopeOption;
  yearly: boolean;
};

type PlotProps = Pick<HistoryRequestProps, "overview" | "locale"> & {
  explore?: ExploreHistory;
  options: AgCartesianChartOptions;
  points: ReportHistoryBatch["points"];
  metric: HistoryMetric;
  seriesLabel: string;
  currencyFormatter: Intl.NumberFormat;
};

export function HistoryPlot(props: PlotProps) {
  const { explore, options } = props;
  if (!explore) return <LocalizedChart options={options} />;
  return <InteractivePlot {...props} explore={explore} />;
}

type InteractiveProps = PlotProps & { explore: ExploreHistory };

function interactiveOptions(
  options: AgCartesianChartOptions,
  onSelect: (period: string) => void,
): AgCartesianChartOptions {
  function seriesNodeClick({ datum }: { datum: { periodValue: string } }) {
    onSelect(datum.periodValue);
  }
  return {
    ...options,
    series: options.series?.map((series) => {
      if (series.type !== "area" && series.type !== "bar") return series;
      return {
        ...series,
        cursor: "pointer",
        nodeClickRange: series.type === "area" ? 12 : "exact",
        listeners: { ...series.listeners, seriesNodeClick },
      };
    }),
  };
}

function usePointSelection({
  explore: { pending, option, yearly },
  points,
  metric,
  overview,
  locale,
  options,
}: InteractiveProps) {
  const picker = useRef<HTMLSelectElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const [selected, select] = useState("");
  const scope = option?.value ?? "total";
  const choices = useMemo(
    () => historyPointChoices(points, overview, metric, locale),
    [points, overview, metric, locale],
  );
  const chart = useMemo(() => {
    if (!choices.length) return options;
    return interactiveOptions(options, (value) => {
      if (!choices.some((item) => item.value === value)) return;
      select(value);
      picker.current?.focus({ preventScroll: true });
      requestAnimationFrame(() =>
        actions.current?.scrollIntoView({ block: "nearest" }),
      );
    });
  }, [options, choices]);

  useLayoutEffect(() => {
    const source = pending.current;
    if (!source) return;
    pending.current = undefined;
    if (
      source.view.metric !== metric ||
      source.view.scope !== scope ||
      source.yearly !== yearly
    )
      return;
    const choice = choices.find((item) => item.period === source.period);
    const element = picker.current;
    if (!choice || !element) return;
    select(choice.value);
    element.focus({ preventScroll: true });
    window.scrollBy(0, element.getBoundingClientRect().top - source.offset);
  }, [pending, choices, metric, scope, yearly]);

  function clear() {
    select("");
    picker.current?.focus();
  }
  const choice = choices.find((item) => item.value === selected);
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
            ? `${t("reports:closingBalance")} (${choice.close})`
            : choice.label,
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
  function navigate(target?: HistoryAccountDrillTarget) {
    if (!choice || !picker.current) return;
    open(
      {
        view: { metric, scope: option?.value ?? "total" },
        yearly,
        period: choice.period,
        offset: picker.current.getBoundingClientRect().top,
      },
      target,
    );
  }
  return (
    <>
      <LocalizedChart options={chart} />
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
                  {item.label}
                </option>
              ))}
            </NativeSelect>
            {choice && (
              <PointActions
                current={choice.current}
                {...{ metric, option, navigate, clear }}
              />
            )}
          </Group>
          <PointStatus {...props} choice={choice} />
        </Stack>
      )}
    </>
  );
}
