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
import { resolveHistoryAccountDrillTarget } from "@/shared/reporting/history-account-drilldown";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import type { ReportHistoryBatch } from "./monthly-history";
import type { HistoryRequestProps } from "./use-report-history";
import {
  historyPointPeriod,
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

function InteractivePlot({
  explore: { open, pending, option, yearly },
  options,
  points,
  overview,
  metric,
  seriesLabel,
  currencyFormatter,
  locale,
}: PlotProps & { explore: ExploreHistory }) {
  const { t } = useTranslation(["reports", "navigation"]);
  const picker = useRef<HTMLSelectElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const [selected, select] = useState("");
  const scope = option?.value ?? "total";
  const choices = useMemo(() => {
    const dates = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      timeZone: "UTC",
    });
    return points.flatMap((point) => {
      if (point.valuation?.[metric] === "unavailable") return [];
      const range = historyPointPeriod(point, overview);
      if (!range) return [];
      const end = new Date(range.to);
      return [
        {
          ...range,
          value: point.periodValue,
          label: dates.formatRange(new Date(range.from), end),
          close: dates.format(end),
          point,
        },
      ];
    });
  }, [points, metric, overview, locale]);
  const chart = useMemo<AgCartesianChartOptions>(() => {
    function seriesNodeClick({ datum }: { datum: { periodValue: string } }) {
      if (!choices.some((item) => item.value === datum.periodValue)) return;
      select(datum.periodValue);
      picker.current?.focus({ preventScroll: true });
      requestAnimationFrame(() =>
        actions.current?.scrollIntoView({ block: "nearest" }),
      );
    }
    return {
      ...options,
      series: options.series?.map((series) => {
        if (
          !choices.length ||
          (series.type !== "area" && series.type !== "bar")
        )
          return series;
        return {
          ...series,
          cursor: "pointer",
          nodeClickRange: series.type === "area" ? 12 : "exact",
          listeners: { ...series.listeners, seriesNodeClick },
        };
      }),
    };
  }, [options, choices]);

  useLayoutEffect(() => {
    const source = pending.current;
    if (!source) return;
    if (
      source.view.metric !== metric ||
      source.view.scope !== scope ||
      source.yearly !== yearly
    )
      return;
    const choice = choices.find((item) => item.period === source.period);
    if (!choice) return;
    pending.current = undefined;
    select(choice.value);
    const element = picker.current!;
    element.focus({ preventScroll: true });
    window.scrollBy(0, element.getBoundingClientRect().top - source.offset);
  }, [pending, choices, metric, scope, yearly]);

  const choice = choices.find((item) => item.value === selected);
  const detail = resolveHistoryAccountDrillTarget({
    metric,
    scope,
    options: option ? [option] : [],
  });
  function clear() {
    select("");
    picker.current?.focus();
  }
  function navigate(target?: NonNullable<typeof detail>) {
    if (!choice) return;
    open(
      {
        view: { metric, scope },
        yearly,
        period: choice.period,
        offset: picker.current!.getBoundingClientRect().top,
      },
      target,
    );
  }
  const point = choice?.point;
  const issue =
    point?.valuation?.[metric] ??
    (point?.incomplete?.[isAreaHistoryMetric(metric) ? "balances" : "flows"]
      ? "partial"
      : undefined);
  return (
    <>
      <LocalizedChart options={chart} />
      {choices.length > 0 && (
        <Stack
          ref={actions}
          gap="xs"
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
              size="sm"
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
              <>
                {choice.current ? (
                  <Text size="sm" c="dimmed">
                    {t("reports:currentPeriod")}
                  </Text>
                ) : (
                  <Button size="sm" variant="light" onClick={() => navigate()}>
                    {t("navigation:dashboard")}
                  </Button>
                )}
                {detail && (
                  <Button
                    size="sm"
                    variant="light"
                    onClick={() => navigate(detail)}
                  >
                    {detail.kind === "reconciliation"
                      ? t("reports:reconciliation")
                      : metric === "income" || metric === "expenses"
                        ? t("reports:categoryLedger")
                        : t("reports:accountLedger")}
                  </Button>
                )}
                <CloseButton
                  size="lg"
                  aria-label={t("reports:close")}
                  onClick={clear}
                />
              </>
            )}
          </Group>
          <Text role="status" size="sm" hidden={!choice}>
            {choice &&
              point &&
              [
                seriesLabel,
                isAreaHistoryMetric(metric)
                  ? `${t("reports:closingBalance")} (${choice.close})`
                  : choice.label,
                formatHistoryActual(point[metric], issue, currencyFormatter, t),
              ].join(" · ")}
          </Text>
        </Stack>
      )}
    </>
  );
}
