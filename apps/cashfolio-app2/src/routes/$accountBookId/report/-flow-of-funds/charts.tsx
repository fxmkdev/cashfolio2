import type {
  AgStandaloneChartOptions,
  AgCartesianChartOptions,
  AgBarSeriesOptions,
} from "ag-charts-community";
import { AgCharts } from "ag-charts-react";
import { Text, Button, Group } from "@mantine/core";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { FundNode } from "@/shared/reporting/flow-of-funds";
import { buildCommonChartThemeParams } from "../-breakdown/-breakdown-chart-options";
import { getReportNodeLabel } from "../-breakdown/-account-label";
import type { Ribbon } from "./chart-model";
import classes from "../-page-view.module.css";

type ChartProps = {
  colors: DashboardChartThemeColors;
  format: Intl.NumberFormat;
  violet: string;
};
export function SourcesChart({
  links,
  scope,
  onOpen,
  colors,
  format,
  violet,
}: ChartProps & {
  links: Ribbon[];
  scope: string;
  onOpen: (link: Ribbon) => void;
}) {
  const byId = new Map(links.map((l) => [l.id, l]));
  const label = (id: string) => byId.get(id)?.label ?? scope;
  const color = (link?: Ribbon) =>
    !link?.node
      ? colors.incomeFillColor
      : link.valuation
        ? violet
        : link.direction === "inflows"
          ? colors.positiveMarkerColor
          : colors.negativeMarkerColor;
  const options: AgStandaloneChartOptions<Ribbon> = {
    data: links,
    height: Math.max(390, links.length * 28),
    background: { visible: false },
    theme: { params: buildCommonChartThemeParams(colors) },
    series: [
      {
        type: "sankey",
        fromKey: "from",
        toKey: "to",
        sizeKey: "size",
        sizeName: "Amount",
        label: {
          formatter: ({ value }) => label(String(value)),
          edgePlacement: "inside",
        },
        node: {
          width: 12,
          spacing: 22,
          cornerRadius: 3,
          itemStyler: ({ label }) => ({ fill: color(byId.get(label ?? "")) }),
        },
        link: {
          fillOpacity: 0.35,
          itemStyler: ({ datum }) => ({ fill: color(datum) }),
        },
        tooltip: {
          renderer: ({ datum, title, size }) => ({
            heading: datum?.label ?? label(String(title)),
            data: [{ label: "Amount", value: format.format(size) }],
          }),
        },
        listeners: {
          seriesNodeDoubleClick: ({ datum, itemId }) => {
            const link = byId.get(datum?.id ?? String(itemId));
            if (link?.node) onOpen(link);
          },
        },
      },
    ],
  };
  return links.length ? (
    <div className={classes.chartViewport}>
      <AgCharts options={options} />
    </div>
  ) : (
    <Text c="dimmed">No flows for this period.</Text>
  );
}
export function AllocationChart({
  nodes,
  valuations,
  onOpen,
  colors,
  format,
  violet,
}: ChartProps & {
  nodes: FundNode[];
  valuations: boolean;
  onOpen: (node: FundNode, valuation: boolean) => void;
}) {
  const visible = (node: FundNode): boolean =>
    !!(node.movement || (valuations && node.valuation));
  const hasActivity = (node: FundNode): boolean =>
    visible(node) || node.children.some(hasActivity);
  // Zero-length bars cannot receive a double-click.
  const offsetGroups = nodes.filter(
    (n) => !visible(n) && n.children.some(hasActivity),
  );
  const data = nodes
    .filter(visible)
    .sort((a, b) =>
      valuations ? b.change - a.change : b.movement - a.movement,
    );
  const labels = new Map(data.map((n) => [n.id, getReportNodeLabel(n)]));
  const series = (valuation: boolean): AgBarSeriesOptions<FundNode> => ({
    type: "bar",
    direction: "horizontal",
    xKey: "id",
    yKey: valuation ? "valuation" : "movement",
    yName: valuation ? "Gains/Losses" : "Transaction Movement",
    fill: valuation ? violet : colors.incomeFillColor,
    tooltip: {
      renderer: ({ datum }) => ({
        heading: getReportNodeLabel(datum),
        data: [
          {
            label: "Transaction Movement",
            value: format.format(datum.movement),
          },
          ...(valuations
            ? [
                {
                  label: "Gains/Losses",
                  value: format.format(datum.valuation),
                },
                { label: "Total Change", value: format.format(datum.change) },
              ]
            : []),
          ...(datum.opening < 0 && datum.closing > datum.opening
            ? [
                {
                  label: "Debt Reduction",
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
  const options: AgCartesianChartOptions<FundNode> = {
    data,
    height: Math.max(390, data.length * 54 + 100),
    background: { visible: false },
    theme: { params: buildCommonChartThemeParams(colors) },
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
            Offsetting Movements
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
          <AgCharts options={options} />
        </div>
      )}{" "}
    </>
  ) : (
    <Text c="dimmed">No account movements for this period.</Text>
  );
}
