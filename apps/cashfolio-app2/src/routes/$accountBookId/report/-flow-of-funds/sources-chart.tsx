import { seriesHighlight } from "@/components/charts/series-highlight";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { AgStandaloneChartOptions } from "ag-charts-community";
import { LocalizedChart } from "@/components/charts/localized-chart";
import { Text } from "@mantine/core";
import { buildCommonChartThemeParams } from "../-breakdown/-breakdown-chart-options";
import type { ChartProps } from "./charts";
import { type Ribbon, type FlowItem, type FlowGraph } from "./chart-model";
import classes from "../-page-view.module.css";

type Props = ChartProps & {
  graph: FlowGraph;
  scope: string;
  width: number;
  onOpen: (item: FlowItem) => void;
};

function nodeName(item: FlowItem) {
  if (!item.node?.children.length && !item.opensValuation) return item.label;
  return (item.expanded ? "▾ " : "▸ ") + item.label;
}

// The native tooltip and style callbacks use the formatted label on implicit
// nodes. Keep that text unique even when a refund and payment share a name.
function nodeLabels(
  items: Map<string, FlowItem>,
  scope: string,
  focused: boolean,
  width: number,
  format: Intl.NumberFormat,
  t: TFunction<string>,
) {
  const names = new Map<string, string>();
  const labels = new Map<string, FlowItem>();
  for (const item of items.values()) {
    const text = nodeName(item);
    const suffix =
      (focused || item.expanded || item.opensValuation) && width >= 550
        ? " · " + format.format(item.amount)
        : "";
    let label = text + suffix;
    let occurrence = 1;
    while (labels.has(label) || label === scope) {
      const side =
        item.direction === "inflows" ? t("reports:in") : t("reports:out");
      label =
        text +
        " (" +
        side +
        (occurrence === 1 ? "" : " " + occurrence) +
        ")" +
        suffix;
      occurrence++;
    }
    names.set(item.id, label);
    labels.set(label, item);
  }
  return { names, labels };
}

export function SourcesChart({
  graph,
  scope,
  width,
  onOpen,
  colors,
  format,
  violet,
}: Props) {
  const { t } = useTranslation("reports");

  const { links, items, ancestors } = graph;
  const selected = Array.from(items.values()).some((item) => item.expanded);
  const color = (item?: FlowItem) => {
    if (!item) return graph.detail ? violet : colors.incomeFillColor;
    if (item.valuation && (!graph.detail || !item.node)) return violet;
    if (!item.node) return colors.incomeFillColor;
    return item.direction === "inflows"
      ? colors.positiveMarkerColor
      : colors.negativeMarkerColor;
  };
  const { names, labels } = nodeLabels(
    items,
    scope,
    graph.detail || !!ancestors.length,
    width,
    format,
    t,
  );
  const name = (id: string) => items.get(id)?.label ?? scope;
  const options: AgStandaloneChartOptions<Ribbon> = {
    data: links,
    height: Math.max(370, graph.density * 39 + 54),
    background: { visible: false },
    theme: { params: buildCommonChartThemeParams(colors) },
    locale: {
      getLocaleText: ({ key, variables }) => {
        if (key !== "ariaAnnounceFlowProportionLink") return;
        const { from, to } = variables;
        const link = links.find((l) => l.from === from && l.to === to);
        if (link)
          return t("reports:flowLink", {
            from: name(from),
            to: name(to),
            amount: format.format(link.item.amount),
          });
      },
    },
    series: [
      {
        type: "sankey",
        highlight: seriesHighlight.sankey,
        fromKey: "from",
        toKey: "to",
        sizeKey: "size",
        sizeName: t("reports:amount"),
        label: {
          formatter: ({ value }) => {
            return names.get(String(value)) ?? scope;
          },
          edgePlacement: "inside",
          wrapping: "never",
          truncate: true,
          fontSize: 13,
          spacing: 8,
        },
        node: {
          alignment: "center",
          sort: "data",
          width: 14,
          spacing: 24,
          cornerRadius: 3,
          itemStyler: ({ label: key }) => {
            const item = items.get(key ?? "") ?? labels.get(key ?? "");
            return {
              fill: color(item),
              fillOpacity: selected && item && !item.selected ? 0.62 : 1,
              strokeWidth: item?.expanded ? 1.5 : 0,
              stroke: colors.chartTextColor,
            };
          },
        },
        link: {
          itemStyler: ({ datum, highlightState }) => ({
            fill: color(datum.item),
            fillOpacity:
              highlightState === "highlighted-item"
                ? 0.55
                : datum.item.selected
                  ? 0.42
                  : selected
                    ? 0.15
                    : 0.3,
          }),
        },
        tooltip: {
          renderer: ({ datum, title, size }) => {
            const item = datum?.item ?? labels.get(String(title));
            return {
              heading: item?.label ?? scope,
              data: [
                {
                  label: t("reports:amount"),
                  value: format.format(item?.amount ?? size),
                },
                ...(item?.opensValuation
                  ? [
                      {
                        label: t("reports:details"),
                        value: t("reports:viewGains"),
                      },
                    ]
                  : []),
                ...(item?.node?.children.length
                  ? [
                      {
                        label: t("reports:group"),
                        value: item.expanded
                          ? t("reports:collapse")
                          : t("reports:expand"),
                      },
                    ]
                  : []),
              ],
            };
          },
        },
        listeners: {
          seriesNodeClick: ({ datum, itemId }) => {
            const item = datum?.item ?? items.get(String(itemId));
            if (item?.node || item?.opensValuation) onOpen(item);
          },
        },
      },
    ],
  };
  return links.length ? (
    <div className={classes.chartViewport}>
      <LocalizedChart options={options} />
    </div>
  ) : (
    <Text c="dimmed">
      {graph.netted
        ? t("reports:netAccounts")
        : graph.offsetting
          ? t("reports:offset")
          : t("reports:noFlows")}
    </Text>
  );
}
