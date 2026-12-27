import { Button, Group, SegmentedControl, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import { IconFold } from "@tabler/icons-react";
import type {
  FundDirection,
  FundNode,
  FundSummary,
} from "@/shared/reporting/flow-of-funds";
import type { ChartProps } from "./charts";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { buildRibbons, type FlowItem } from "./chart-model";
import type { sourceNavigation } from "./flow-navigation";
import { navigateGroup } from "./flow-navigation";
import { FlowMenu, FlowBreadcrumbs } from "./source-controls";
import { SourcesChart } from "./sources-chart";

type Props = ChartProps &
  ReturnType<typeof sourceNavigation> & {
    data: FundSummary;
    grouping: ReportingGrouping;
    scopeName: string;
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
  paths,
  onPaths,
  mode,
  onMode,
  inDetail,
  onDetail,
  open,
  ...chart
}: Props) {
  const { ref, width } = useElementSize();
  const graph = buildRibbons(
    data,
    inDetail ? "detail" : mode,
    paths,
    width,
    grouping,
  );
  const { ancestors } = graph;
  const focus = ancestors.at(-1);
  const items = Array.from(graph.items.values());
  const expanded = items.filter((i) => i.expanded);
  const result = graph.items.get("net-valuation");
  function activate(item: FlowItem) {
    if (item.opensValuation) onDetail(true);
    else if (item.node?.children.length)
      onPaths(navigateGroup(paths, graph, item, width));
    else if (item.node?.target)
      open(
        item.node,
        item.valuation,
        item.node.target.kind === "source" ? item.direction : undefined,
      );
  }
  return (
    <>
      <Group justify="space-between" gap="xs">
        <Group gap="xs">
          <Text size="sm" fw={500}>
            Gains/Losses
          </Text>
          <SegmentedControl
            aria-label="Gains/Losses Display"
            size="sm"
            color="violet"
            value={mode}
            onChange={onMode}
            data={[
              { value: "exclude", label: "Exclude" },
              { value: "net", label: "Net" },
              { value: "gross", label: "Gross" },
            ]}
          />
          {graph.offsetting && !focus && (
            <Button
              size="compact-sm"
              variant="light"
              color="violet"
              onClick={() => onDetail(true)}
            >
              View Gains/Losses
            </Button>
          )}
        </Group>
        <Group gap="xs">
          {!!items.length && (
            <FlowMenu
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
            Collapse All
          </Button>
        </Group>
      </Group>
      {(inDetail || focus) && (
        <Group justify="space-between" gap="xs">
          <FlowBreadcrumbs
            {...{ graph, scopeName, paths, onPaths, onDetail }}
          />
          {inDetail && !focus && (
            <Group gap="md">
              <Text size="sm" fw={500} c="var(--mantine-color-green-text)">
                Gains {chart.format.format(graph.gains)}
              </Text>
              <Text size="sm" fw={500} c="var(--mantine-color-red-text)">
                Losses {chart.format.format(graph.losses)}
              </Text>
              <Text size="sm" fw={600} c="var(--mantine-color-violet-text)">
                Net {chart.format.format(graph.displayedChange)}
              </Text>
            </Group>
          )}
        </Group>
      )}
      <div ref={ref}>
        <SourcesChart
          {...chart}
          graph={graph}
          width={width}
          scope={inDetail ? "Gains/Losses" : scopeName}
          onOpen={activate}
        />
      </div>
      {!!items.length && (
        <Text size="xs" c="dimmed" aria-live="polite">
          {focus
            ? "Showing " + focus.label + ". "
            : expanded.length
              ? "Expanded " + expanded.map((n) => n.label).join(" and ") + ". "
              : ""}
          {inDetail && !focus
            ? "Gains enter from the left. Losses leave on the right. "
            : ""}
          {result &&
            "Select " + result.label + " to explore gains and losses. "}
          Select a group to expand or collapse it. Select an account or category
          to see details.
        </Text>
      )}
      {graph.rounded && (
        <Text size="xs" c="dimmed">
          The chart uses unrounded amounts. Rounded labels may not add up to the
          total.
        </Text>
      )}
      {graph.displayedChange !== graph.expectedChange && (
        <Text size="xs" c="dimmed">
          The chart contributions differ from{" "}
          {inDetail
            ? "reported Gains/Losses"
            : mode === "exclude"
              ? "Net Flow"
              : "Total Change"}
          .
        </Text>
      )}
    </>
  );
}
