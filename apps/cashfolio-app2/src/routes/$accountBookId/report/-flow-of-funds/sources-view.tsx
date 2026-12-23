import {
  Anchor,
  Breadcrumbs,
  Button,
  Group,
  Menu,
  Switch,
  Text,
} from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import {
  IconArrowUp,
  IconChevronDown,
  IconFold,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react";
import type {
  FundDirection,
  FundNode,
  FundSummary,
} from "@/shared/reporting/flow-of-funds";
import type { ChartProps } from "./charts";
import {
  buildRibbons,
  directions,
  sideName,
  type FlowItem,
  type FlowPaths,
} from "./chart-model";
import { back, navigateGroup } from "./flow-navigation";
import { SourcesChart } from "./sources-chart";

type Props = ChartProps & {
  data: FundSummary;
  scopeName: string;
  paths: FlowPaths;
  valuations: boolean;
  onPaths: (next: FlowPaths) => void;
  onValuations: (next: boolean) => void;
  open: (node: FundNode, valuation: boolean, direction?: FundDirection) => void;
};

// Tiny ribbons and labels that cannot fit in the plot still need a
// keyboard and touch target. Expose the same actions in diagram order.
function FlowMenu({
  items,
  activate,
  format,
}: {
  items: FlowItem[];
  activate: (item: FlowItem) => void;
  format: Intl.NumberFormat;
}) {
  return (
    <Menu position="bottom-end" shadow="md" width="auto" withinPortal>
      <Menu.Target>
        <Button
          size="compact-sm"
          variant="subtle"
          rightSection={<IconChevronDown size={14} />}
        >
          Explore Flows
        </Button>
      </Menu.Target>
      <Menu.Dropdown
        mah={360}
        maw="calc(100vw - 2rem)"
        style={{ overflowY: "auto" }}
      >
        {directions.map((side) => {
          const group = items.filter((n) => n.node && n.direction === side);
          if (!group.length) return null;
          return (
            <div key={side}>
              <Menu.Label>{sideName(side)}</Menu.Label>
              {group.map((item) => {
                const toggle = !!item.node?.children.length;
                const Icon = item.expanded ? IconMinus : IconPlus;
                const action = toggle
                  ? item.expanded
                    ? "Collapse"
                    : "Expand"
                  : "Open";
                return (
                  <Menu.Item
                    key={item.id}
                    aria-label={[
                      action,
                      item.label,
                      sideName(side),
                      format.format(item.amount),
                    ].join(" ")}
                    onClick={() => activate(item)}
                    leftSection={toggle ? <Icon size={14} /> : undefined}
                    rightSection={
                      <Text size="xs" c="dimmed">
                        {format.format(item.amount)}
                      </Text>
                    }
                  >
                    {item.label}
                  </Menu.Item>
                );
              })}
            </div>
          );
        })}
      </Menu.Dropdown>
    </Menu>
  );
}

export function SourcesView({
  data,
  scopeName,
  paths,
  onPaths,
  valuations,
  onValuations,
  open,
  ...chart
}: Props) {
  const { ref, width } = useElementSize();
  const graph = buildRibbons(data, valuations, paths, width);
  const { ancestors } = graph;
  const focus = ancestors.at(-1);
  const items = Array.from(graph.items.values());
  const expanded = items.filter((i) => i.expanded);
  const scope = () => onPaths({ ...paths, focus: [] });
  function activate(item: FlowItem) {
    if (item.node?.children.length)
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
        <Switch
          label="Include Gains/Losses"
          color="violet"
          size="sm"
          checked={valuations}
          onChange={(e) => onValuations(e.currentTarget.checked)}
        />
        <Group gap="xs">
          {!!items.length && (
            <FlowMenu items={items} activate={activate} format={chart.format} />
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
      {focus && (
        <Group gap="xs">
          <Button
            size="compact-sm"
            variant="subtle"
            leftSection={<IconArrowUp size={14} />}
            onClick={() => onPaths(back(paths, graph, width))}
          >
            Up
          </Button>
          <Breadcrumbs separator="/" styles={{ root: { flexWrap: "wrap" } }}>
            <Anchor component="button" size="sm" onClick={scope}>
              {scopeName}
            </Anchor>
            <Text size="sm" c="dimmed">
              {sideName(focus.direction)}
            </Text>
            {ancestors.map((n) =>
              n === focus ? (
                <Text key={n.id} size="sm" fw={600}>
                  {n.label}
                </Text>
              ) : (
                <Anchor
                  key={n.id}
                  component="button"
                  size="sm"
                  onClick={() =>
                    onPaths({ ...paths, focus: [n.direction, ...n.path] })
                  }
                >
                  {n.label}
                </Anchor>
              ),
            )}
          </Breadcrumbs>
        </Group>
      )}
      <div ref={ref}>
        <SourcesChart
          {...chart}
          graph={graph}
          width={width}
          scope={scopeName}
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
          Select a group to expand or collapse it. Select an account or category
          to see details.
        </Text>
      )}
      {graph.rounded && (
        <Text size="xs" c="dimmed">
          Child amounts are rounded independently. Their displayed sum may
          differ from the group total.
        </Text>
      )}
      {graph.displayedChange !== (valuations ? data.change : data.movement) && (
        <Text size="xs" c="dimmed">
          The chart uses displayed contributions. Their sum differs from the
          reported total.
        </Text>
      )}
    </>
  );
}
