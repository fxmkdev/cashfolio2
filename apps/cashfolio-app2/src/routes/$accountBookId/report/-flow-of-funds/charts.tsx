import { useDisplay } from "../-display";
import type { FundScope } from "@/shared/reporting/flow-of-funds";
import { seriesHighlight } from "@/components/charts/series-highlight";
import { useTranslation } from "react-i18next";
import type {
  AgCartesianChartOptions,
  AgBarSeriesOptions,
} from "ag-charts-community";
import { LocalizedChart } from "@/components/charts/localized-chart";
import { Text, Button, Group } from "@mantine/core";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { FundNode } from "@/shared/reporting/flow-of-funds";
import { buildCommonChartThemeParams } from "../-breakdown/-breakdown-chart-options";
import { getReportNodeLabel } from "../-breakdown/-account-label";

import classes from "../-page-view.module.css";

type ChartNode = FundNode & {
  bar?: number | null;
  valuationBar?: number | null;
};
export type ChartProps = {
  colors: DashboardChartThemeColors;
  format: Intl.NumberFormat;
  violet: string;
};
export function AllocationChart({
  nodes,
  scope,
  valuations,
  onOpen,
  colors,
  format,
  violet,
}: ChartProps & {
  nodes: FundNode[];
  scope: FundScope;
  valuations: boolean;
  onOpen: (node: FundNode, valuation: boolean) => void;
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const movement = (node: FundNode) =>
    display?.fundMovements(scope, node).movement;
  const visible = (node: FundNode): boolean =>
    !!(
      (display
        ? node.allocationIssue || node.availableMovement || node.movement
        : node.movement) ||
      (valuations && node.valuation)
    );
  const hasActivity = (node: FundNode): boolean =>
    visible(node) || node.children.some(hasActivity);
  // Zero-length bars cannot receive a double-click.
  const offsetGroups = nodes.filter(
    (n) => !visible(n) && n.children.some(hasActivity),
  );
  const ranked = nodes
    .filter(visible)
    .sort((a, b) =>
      valuations ? b.change - a.change : b.movement - a.movement,
    );
  const data = display
    ? ranked.map((node) => ({
        ...node,
        bar:
          movement(node)?.value === null
            ? null
            : (node.availableMovement ?? node.movement) / display.divisor,
        valuationBar: node.valuation / display.divisor,
      }))
    : ranked;
  const labels = new Map(
    data.map((n) => {
      const figure = movement(n);
      const label = getReportNodeLabel(n);
      return [
        n.id,
        display && figure?.issue
          ? [label, display.format(figure), display.detail(figure)].join(" · ")
          : label,
      ];
    }),
  );
  const series = (valuation: boolean): AgBarSeriesOptions<ChartNode> => ({
    type: "bar",
    highlight: seriesHighlight.bar,
    direction: "horizontal",
    xKey: "id",
    yKey: display
      ? valuation
        ? "valuationBar"
        : "bar"
      : valuation
        ? "valuation"
        : "movement",
    yName: valuation ? t("reports:gainsLosses") : t("reports:movement"),
    fill: valuation ? violet : colors.incomeFillColor,
    tooltip: {
      renderer: ({ datum }) => ({
        heading: getReportNodeLabel(datum),
        data: [
          {
            label: [t("reports:movement"), display?.caption]
              .filter(Boolean)
              .join(" · "),
            value: display
              ? display.tooltip(display.fundMovements(scope, datum).movement)
              : format.format(datum.movement),
          },
          ...(valuations
            ? [
                {
                  label: t("reports:gainsLosses"),
                  value: display
                    ? display.tooltip(display.amount(datum.valuation))
                    : format.format(datum.valuation),
                },
                {
                  label: t("reports:change"),
                  value: display
                    ? display.tooltip(display.amount(datum.change))
                    : format.format(datum.change),
                },
              ]
            : []),
          ...(datum.opening < 0 && datum.closing > datum.opening
            ? [
                {
                  label: [t("reports:debtReduction"), display?.totals]
                    .filter(Boolean)
                    .join(" · "),
                  value: format.format(
                    Math.min(-datum.opening, datum.closing - datum.opening),
                  ),
                },
              ]
            : []),
        ],
      }),
    },
    listeners: {
      seriesNodeDoubleClick: ({ datum }) => onOpen(datum, valuation),
    },
  });
  const options: AgCartesianChartOptions<ChartNode> = {
    data,
    height: Math.max(390, data.length * 54 + 100),
    background: { visible: false },
    theme: { params: buildCommonChartThemeParams(colors) },
    tooltip: { mode: valuations ? "shared" : "single" },
    series: valuations ? [series(false), series(true)] : [series(false)],
    axes: {
      y: {
        type: "category",
        label: {
          formatter: ({ value }) => labels.get(String(value)) ?? String(value),
        },
      },
      x: {
        type: "number",
        crossLines: [{ type: "line", value: 0, stroke: colors.zeroLineColor }],
      },
    },
    legend: { position: "bottom" },
  };
  return data.length || offsetGroups.length ? (
    <>
      {offsetGroups.length > 0 && (
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            {t("reports:offsetting")}
          </Text>
          {offsetGroups.map((n) => (
            <Button
              key={n.id}
              variant="light"
              size="compact-sm"
              onClick={() => onOpen(n, false)}
            >
              {n.label}
            </Button>
          ))}
        </Group>
      )}
      {data.length > 0 && (
        <div className={classes.chartViewport}>
          <LocalizedChart options={options} />
        </div>
      )}{" "}
    </>
  ) : (
    <Text c="dimmed">{t("reports:noMovements")}</Text>
  );
}
