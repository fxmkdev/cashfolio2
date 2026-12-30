import { useCallback, useEffect, useRef } from "react";
import { useDisplay, type ReportDisplay } from "../-display";
import { seriesHighlight } from "@/components/charts/series-highlight";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type {
  AgSankeySeriesOptions,
  AgStandaloneChartOptions,
} from "ag-charts-community";
import { LocalizedChart } from "@/components/charts/localized-chart";
import { Text } from "@mantine/core";
import { buildCommonChartThemeParams } from "../-breakdown/-breakdown-chart-options";
import type { ChartProps } from "./charts";
import {
  flowNodeLabel,
  sideName,
  type Ribbon,
  type FlowItem,
  type FlowGraph,
} from "./chart-model";
import classes from "../-page-view.module.css";

type Props = ChartProps & {
  graph: FlowGraph;
  scope: string;
  width: number;
  onOpen: (item: FlowItem) => void;
  onNavigate: (singles: FlowItem[], isolate?: FlowItem) => void;
  onReset: () => void;
};

const pointerRange = 8;

// The native tooltip and style callbacks use the formatted label on implicit
// nodes. Keep that text unique even when a refund and payment share a name.
function nodeLabels(
  items: Map<string, FlowItem>,
  scope: string,
  focused: boolean,
  width: number,
  format: Intl.NumberFormat,
  t: TFunction<string>,
  display?: ReportDisplay,
) {
  const names = new Map<string, string>();
  const labels = new Map<string, FlowItem>();
  for (const item of items.values()) {
    const amount = display?.format(ribbonFigure(display, item));
    let label = flowNodeLabel(item, format, width, focused, "", amount);
    let occurrence = 1;
    while (labels.has(label) || label === scope) {
      const side =
        item.direction === "inflows" ? t("reports:in") : t("reports:out");
      const qualifier =
        " (" + side + (occurrence === 1 ? "" : " " + occurrence) + ")";
      label = flowNodeLabel(item, format, width, focused, qualifier, amount);
      occurrence++;
    }
    names.set(item.id, label);
    labels.set(label, item);
  }
  return { names, labels };
}

export function ribbonFigure(display: ReportDisplay, item: FlowItem) {
  return display.amount(item.amount, item.node?.sourceIssues?.[item.direction]);
}

function flowStyles(
  { graph, colors, violet }: Props,
  labels: Map<string, FlowItem>,
  selected: boolean,
): Pick<AgSankeySeriesOptions<Ribbon>, "node" | "link"> {
  const { items } = graph;
  const color = (item?: FlowItem) => {
    if (!item) return graph.detail ? violet : colors.incomeFillColor;
    if (item.valuation && (!graph.detail || !item.node)) return violet;
    if (!item.node) return colors.incomeFillColor;
    return item.direction === "inflows"
      ? colors.positiveMarkerColor
      : colors.negativeMarkerColor;
  };
  return {
    node: {
      alignment: "center",
      sort: "data",
      width: 14,
      spacing: 24,
      cornerRadius: 3,
      itemStyler: ({ label: key, highlightState }) => {
        const item = items.get(key ?? "") ?? labels.get(key ?? "");
        const hovered = highlightState === "highlighted-item";
        return {
          fill: color(item),
          fillOpacity:
            selected && item && !item.selected && !hovered ? 0.62 : 1,
          strokeWidth:
            item?.expanded || hovered ? 1.5 : item?.selected ? 0.5 : 0,
          stroke: colors.chartTextColor,
        };
      },
    },
    link: {
      itemStyler: ({ datum, highlightState }) => ({
        fill: color(datum.item),
        fillOpacity:
          highlightState === "highlighted-item"
            ? 0.9
            : datum.item.selected
              ? 0.68
              : selected
                ? 0.15
                : 0.3,
      }),
    },
  };
}

function tooltipRows(
  item: FlowItem | undefined,
  amount: string,
  t: TFunction<string>,
  caption?: string,
) {
  const rows = [{ label: caption ?? t("reports:amount"), value: amount }];
  if (item?.opensValuation)
    rows.push({ label: t("reports:details"), value: t("reports:viewGains") });
  if (item?.node?.children.length)
    rows.push({
      label: t("reports:group"),
      value: item.expanded ? t("reports:collapse") : t("reports:expand"),
    });
  return rows;
}

// AG Charts emits clicks before the double-click. Keep the layout still until
// the gesture resolves, including AG Charts' 505 ms double-tap window.
const groupClickDelay = 510;

// AG Charts chooses the target on release. A second press can begin before
// the timeout and end after it, so suspend layout changes through release.
function useClickTimer(graph: FlowGraph) {
  const timer = useRef<number | undefined>(undefined);
  const press = useRef<AbortController | undefined>(undefined);

  const cancel = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    press.current?.abort();
    press.current = undefined;
  }, []);

  function schedule(commit: () => void) {
    cancel();
    timer.current = window.setTimeout(commit, groupClickDelay);
  }

  function pause(commit: () => void) {
    if (timer.current === undefined) return;
    cancel();
    const controller = new AbortController();
    press.current = controller;
    const resume = () => schedule(commit);
    // The pointer may leave the chart before release.
    const options = { capture: true, signal: controller.signal };
    window.addEventListener("pointerup", resume, options);
    window.addEventListener("pointercancel", resume, options);
    window.addEventListener("blur", resume, { signal: controller.signal });
  }

  const pending = useRef<FlowItem[]>([]);
  const backgroundClicks = useRef(0);
  const clear = useCallback(() => {
    cancel();
    pending.current = [];
    backgroundClicks.current = 0;
  }, [cancel]);
  // Switching views or navigating via the menu invalidates queued clicks.
  useEffect(() => clear, [clear, graph]);

  return { clear, schedule, pause, pending, backgroundClicks };
}

function useFlowClicks({ graph, onOpen, onNavigate, onReset }: Props) {
  const { clear, schedule, pause, pending, backgroundClicks } =
    useClickTimer(graph);

  function commit(isolate?: FlowItem) {
    const singles = pending.current;
    clear();
    const last = isolate ?? singles.at(-1);
    if (last?.opensValuation) onOpen(last);
    else onNavigate(singles, isolate);
  }

  const listeners: AgSankeySeriesOptions<Ribbon>["listeners"] = {
    seriesNodeClick: ({ datum, itemId, event }) => {
      const item = datum?.item ?? graph.items.get(String(itemId));
      backgroundClicks.current = 0;
      if (!item?.node && !item?.opensValuation) return;
      if (
        (!item.node?.children.length && !item.opensValuation) ||
        event instanceof KeyboardEvent
      ) {
        if (pending.current.length) commit();
        onOpen(item);
        return;
      }
      pending.current.push(item);
      schedule(() => commit());
    },
    seriesNodeDoubleClick: ({ datum, itemId }) => {
      const item = datum?.item ?? graph.items.get(String(itemId));
      const clicks = pending.current;
      if (
        !item ||
        clicks.at(-1)?.id !== item.id ||
        clicks.at(-2)?.id !== item.id
      )
        return;
      clicks.splice(-2);
      commit(item);
    },
  };
  // AG Charts can pair nearby taps even across a thin ribbon's edge.
  const background = {
    click() {
      backgroundClicks.current++;
    },
    doubleClick() {
      if (backgroundClicks.current < 2) return;
      clear();
      onReset();
    },
  };
  return { listeners, background, press: () => pause(() => commit()) };
}

export function SourcesChart(props: Props) {
  const { graph, scope, width, colors, format } = props;
  const clicks = useFlowClicks(props);
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const { links, items, ancestors } = graph;
  const selected = Array.from(items.values()).some((item) => item.expanded);
  const { names, labels } = nodeLabels(
    items,
    scope,
    graph.detail || !!ancestors.length,
    width,
    format,
    t,
    display,
  );
  const name = (id: string) => items.get(id)?.label ?? scope;
  const options: AgStandaloneChartOptions<Ribbon> = {
    data: links,
    listeners: clicks.background,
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
            amount: display
              ? [
                  display.caption,
                  display.tooltip(ribbonFigure(display, link.item)),
                ].join(" · ")
              : format.format(link.item.amount),
          });
      },
    },
    series: [
      {
        type: "sankey",
        nodeClickRange: pointerRange,
        highlight: seriesHighlight.sankey,
        fromKey: "from",
        toKey: "to",
        sizeKey: "size",
        sizeName: display?.caption ?? t("reports:amount"),
        label: {
          formatter: ({ value }) => {
            return names.get(String(value)) ?? scope;
          },
          edgePlacement: "inside",
          wrapping: "never",
          truncate: true,
          fontSize: 13,
          spacing: 8,
          // Keep thin ribbons from striking through the labels.
          fill: selected ? colors.tooltipBackgroundColor : undefined,
          fillOpacity: 0.68,
          cornerRadius: 3,
          padding: selected ? 2 : 0,
        },
        ...flowStyles(props, labels, selected),
        tooltip: {
          range: pointerRange,
          renderer: ({ datum, title, size }) => {
            const item = datum?.item ?? labels.get(String(title));
            return {
              heading: item?.label ?? scope,
              // Implicit node titles include amounts. Show the side instead so
              // a payment and refund with the same name stay distinguishable.
              title: datum
                ? name(datum.from) + " → " + name(datum.to)
                : item?.node
                  ? sideName(item.direction, graph.detail, t)
                  : "",
              data: tooltipRows(
                item,
                display
                  ? display.tooltip(
                      item ? ribbonFigure(display, item) : display.amount(size),
                    )
                  : format.format(item?.amount ?? size),
                t,
                display?.caption,
              ),
            };
          },
        },
        listeners: clicks.listeners,
      },
    ],
  };
  return links.length ? (
    <div className={classes.chartViewport} onPointerDownCapture={clicks.press}>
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
