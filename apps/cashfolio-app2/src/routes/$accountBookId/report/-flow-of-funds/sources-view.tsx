import { AmountButton } from "../-amount";
import { reportAmount } from "../-amount-format";
import { useMemo } from "react";
import { ribbonDisplay } from "./figures";
import { useDisplay } from "../-display";
import { useTranslation } from "react-i18next";
import { Button, Group, SegmentedControl, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { IconFold } from "@tabler/icons-react";
import type {
  FundDirection,
  FundScope,
  FundNode,
  FundSummary,
} from "@/shared/reporting/flow-of-funds";
import type { ChartProps } from "./charts";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { buildRibbons, type FlowItem, type FlowPaths } from "./chart-model";
import type { sourceNavigation } from "./flow-navigation";
import { focusGroup, navigateGroup } from "./flow-navigation";
import { FlowMenu, FlowBreadcrumbs } from "./source-controls";
import { SourcesChart } from "./sources-chart";

type Props = ChartProps &
  ReturnType<typeof sourceNavigation> & {
    data: FundSummary;
    grouping: ReportingGrouping;
    scopeName: string;
    scope: FundScope;
    open: (
      node: FundNode,
      valuation: boolean,
      direction?: FundDirection,
    ) => void;
  };

export function SourcesView({
  data,
  grouping,
  scopeName,
  scope,
  paths,
  onPaths,
  mode,
  onMode,
  inDetail,
  onDetail,
  open,
  ...chart
}: Props) {
  const display = ribbonDisplay(useDisplay(), scope, mode, data);
  const { t, i18n } = useTranslation("reports");
  function formatFigure(amount: number, label: (value: string) => string) {
    const figure = display?.valuation(amount);
    const visible =
      display && figure
        ? display.summary(figure)
        : reportAmount(chart.format, amount, "chart");
    const precise =
      display && figure ? display.tooltip(figure) : chart.format.format(amount);
    return (
      <AmountButton detail={label(precise)}>{label(visible)}</AmountButton>
    );
  }

  const { ref, width } = useElementSize();
  const { inflows, outflows, focus: focusPath } = paths;
  const chartMode = inDetail ? "detail" : mode;
  // A parent rerender alone must not invalidate a pending chart click.
  const graph = useMemo(
    () =>
      buildRibbons(
        data,
        chartMode,
        { inflows, outflows, focus: focusPath },
        t,
        width,
        grouping,
      ),
    [data, chartMode, inflows, outflows, focusPath, t, width, grouping],
  );
  const { ancestors } = graph;
  const focus = ancestors.at(-1);
  const items = Array.from(graph.items.values());
  const expanded = items.filter((i) => i.expanded);
  const result = graph.items.get("net-valuation");
  function navigate(singles: FlowItem[], isolate?: FlowItem) {
    // Apply quick clicks in order without moving targets between clicks.
    let next: FlowPaths = paths;
    for (const item of singles) {
      const current =
        next === paths
          ? graph
          : buildRibbons(data, chartMode, next, t, width, grouping);
      const target = current.items.get(item.id);
      if (target?.node?.children.length)
        next = navigateGroup(next, current, target, width);
    }
    onPaths(isolate ? focusGroup(next, isolate) : next);
  }
  function activate(item: FlowItem) {
    if (item.opensValuation) onDetail(true);
    else if (item.node?.children.length) navigate([item]);
    else if (item.node?.target)
      open(
        item.node,
        item.valuation,
        item.node.target.kind === "source" && item.node.netWeight === undefined
          ? item.direction
          : undefined,
      );
  }
  return (
    <>
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <Text size="sm" fw={500}>
            {t("reports:gainsLosses")}
          </Text>
          <SegmentedControl
            aria-label={t("reports:gainsDisplay")}
            size="sm"
            color="violet"
            value={mode}
            onChange={onMode}
            data={[
              { value: "exclude", label: t("reports:exclude") },
              { value: "net", label: t("reports:net") },
              { value: "gross", label: t("reports:gross") },
            ]}
          />
          {graph.offsetting && !focus && (
            <Button
              size="compact-sm"
              variant="light"
              color="violet"
              onClick={() => onDetail(true)}
            >
              {t("reports:viewGains")}
            </Button>
          )}
        </Group>
        <Group gap="xs">
          {!!items.length && (
            <FlowMenu
              display={display}
              detail={inDetail}
              items={items}
              activate={activate}
              format={chart.format}
            />
          )}
          <Button
            size="compact-sm"
            variant="subtle"
            color="gray"
            leftSection={<IconFold size={15} />}
            disabled={
              !expanded.length &&
              !paths.inflows.length &&
              !paths.outflows.length &&
              !paths.focus?.length
            }
            onClick={() => onPaths({ inflows: [], outflows: [] })}
          >
            {t("reports:collapseAll")}
          </Button>
        </Group>
      </Group>
      {display &&
        mode !== "exclude" &&
        !inDetail &&
        display.valuation(data.valuation).issue && (
          <Text size="sm">
            {formatFigure(data.valuation, (value) =>
              [t("reports:gainsLosses"), display.caption, value].join(" · "),
            )}
          </Text>
        )}
      {(inDetail || focus) && (
        <Group justify="space-between" gap="xs">
          <FlowBreadcrumbs
            {...{ graph, display, scopeName, paths, onPaths, onDetail }}
            format={chart.format}
          />
          {inDetail && !focus && (
            <Group gap="md">
              <Text size="sm" fw={500} c="var(--mantine-color-green-text)">
                {formatFigure(graph.gains, (amount) =>
                  t("reports:gainAmount", { amount }),
                )}
              </Text>
              <Text size="sm" fw={500} c="var(--mantine-color-red-text)">
                {formatFigure(
                  display && graph.losses ? -graph.losses : graph.losses,
                  (amount) => t("reports:lossAmount", { amount }),
                )}
              </Text>
              <Text size="sm" fw={600} c="var(--mantine-color-violet-text)">
                {formatFigure(graph.displayedChange, (amount) =>
                  t("reports:netAmount", { amount }),
                )}
              </Text>
            </Group>
          )}
        </Group>
      )}
      <div ref={ref}>
        <SourcesChart
          display={display}
          {...chart}
          graph={graph}
          width={width}
          scope={inDetail ? t("reports:gainsLosses") : scopeName}
          onOpen={activate}
          onNavigate={navigate}
          onReset={() => {
            if (focus) onPaths({ ...paths, focus: [] });
            else if (inDetail) onDetail(false);
          }}
        />
      </div>
      {!!items.length && (
        <Text size="xs" c="dimmed" aria-live="polite">
          {focus
            ? t("reports:showing", { name: focus.label })
            : expanded.length
              ? t("reports:expanded", {
                  names: new Intl.ListFormat(i18n.language).format(
                    expanded.map((n) => n.label),
                  ),
                })
              : null}{" "}
          {inDetail && !focus ? t("reports:flowDirections") : null}{" "}
          {result && t("reports:selectResult", { name: result.label })}{" "}
          {t("reports:selectGroup")}
        </Text>
      )}
      {graph.netted && items.length > 0 && (
        <Text size="xs" c="dimmed">
          {t("reports:netAccounts")}
        </Text>
      )}
      {graph.rounded && (
        <Text size="xs" c="dimmed">
          {t("reports:roundingHelp")}
        </Text>
      )}
      {graph.displayedChange !== graph.expectedChange && (
        <Text size="xs" c="dimmed">
          {inDetail
            ? t("reports:differentGains")
            : mode === "exclude"
              ? t("reports:differentFlow")
              : t("reports:differentChange")}
        </Text>
      )}
    </>
  );
}
