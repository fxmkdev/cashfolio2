import {
  Anchor,
  Button,
  Group,
  SegmentedControl,
  Stack,
  Switch,
  Text,
} from "@mantine/core";
import { IconArrowUp } from "@tabler/icons-react";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import type { FundSummary, FundNode } from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import type { useFlowState } from "./use-flow-state";
import { buildRibbons, drill } from "./chart-model";
import { SourcesChart, AllocationChart } from "./charts";
import { FundTable } from "./tables";

type Props = ReturnType<typeof useFlowState> & {
  data: FundSummary;
  grouping: ReportingGrouping;
  colors: DashboardChartThemeColors;
  format: Intl.NumberFormat;
  violet: string;
  open: (node: FundNode, valuation: boolean) => void;
};

export function Breakdown({
  state,
  update,
  storagePrefix,
  data,
  grouping,
  colors,
  format,
  violet,
  open,
}: Props) {
  const { scope, table, allocation, valuations, paths } = state;
  const scopeName = scope === "all" ? "All Funds" : "Cash";
  const nodes = allocation ? data.allocation[grouping] : data.sources;
  const storageKey =
    storagePrefix + ":" + scope + ":" + (allocation ? grouping : "sources");
  const path = (side: string) => paths[scope + ":" + side] ?? [];
  const setPath = (side: string, value: string[]) =>
    update({ paths: { ...paths, [scope + ":" + side]: value } });
  const allocationDrill = drill(nodes, path(grouping));
  const ribbons = buildRibbons(data, valuations, {
    inflows: path("inflows"),
    outflows: path("outflows"),
  });
  const breadcrumbs = (side: string, label: string) => {
    const { ancestors } = drill(nodes, path(side));
    if (!ancestors.length || (!valuations && ancestors[0]?.id === "valuation"))
      return null;
    const ids = ancestors.map((n) => n.id);
    return (
      <Group gap="xs">
        <Button
          size="compact-xs"
          variant="subtle"
          leftSection={<IconArrowUp size={14} />}
          onClick={() => setPath(side, ids.slice(0, -1))}
        >
          Up
        </Button>
        <Anchor component="button" size="sm" onClick={() => setPath(side, [])}>
          {label}
        </Anchor>
        {ancestors.map((n, i) => (
          <Anchor
            component="button"
            size="sm"
            key={n.id}
            onClick={() => setPath(side, ids.slice(0, i + 1))}
          >
            / {n.label}
          </Anchor>
        ))}
      </Group>
    );
  };
  return (
    <Stack gap="sm">
      <Group justify="space-between" gap="xs">
        <SegmentedControl
          size="sm"
          aria-label="Flow Breakdown"
          value={allocation ? "allocation" : "sources"}
          onChange={(v) => update({ allocation: v === "allocation" })}
          data={[
            { label: "Sources & Uses", value: "sources" },
            { label: "Allocation", value: "allocation" },
          ]}
        />
        <SegmentedControl
          size="sm"
          aria-label="Flow View"
          value={table ? "table" : "chart"}
          onChange={(v) => update({ table: v === "table" })}
          data={[
            { label: "Chart", value: "chart" },
            { label: "Table", value: "table" },
          ]}
        />
      </Group>
      {table ? (
        <FundTable
          key={storageKey}
          {...{
            nodes,
            summary: data,
            allocation,
            storageKey,
            format,
            onOpen: open,
          }}
        />
      ) : (
        <>
          <Switch
            checked={valuations}
            onChange={(e) => update({ valuations: e.currentTarget.checked })}
            label="Include Gains/Losses"
            color="violet"
            size="sm"
          />
          {allocation ? (
            <>
              {breadcrumbs(grouping, "All Accounts")}
              <AllocationChart
                {...{ colors, format, violet, valuations }}
                nodes={allocationDrill.nodes}
                onOpen={(n, v) =>
                  n.children.length
                    ? setPath(grouping, [
                        ...allocationDrill.ancestors.map((a) => a.id),
                        n.id,
                      ])
                    : open(n, v)
                }
              />
            </>
          ) : (
            <>
              {breadcrumbs("inflows", "Sources")}
              {breadcrumbs("outflows", "Uses")}
              <SourcesChart
                {...{ colors, format, violet }}
                scope={scopeName}
                links={ribbons.links}
                onOpen={(l) => {
                  if (l.node?.children.length) setPath(l.direction, l.path);
                  else if (l.node) open(l.node, l.valuation);
                }}
              />
              {ribbons.displayedChange !==
                (valuations ? data.change : data.movement) && (
                <Text size="xs" c="dimmed">
                  The chart uses displayed contributions. Their sum differs from
                  the reported total.
                </Text>
              )}
            </>
          )}
          <Text size="xs" c="dimmed">
            Double-click a group to drill down or an account to open details.
          </Text>
        </>
      )}
    </Stack>
  );
}
