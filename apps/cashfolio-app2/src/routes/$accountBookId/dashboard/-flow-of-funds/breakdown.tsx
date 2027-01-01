import { useTranslation } from "react-i18next";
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
import type {
  FundSummary,
  FundNode,
  FundDirection,
} from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import type { useFlowState } from "./use-flow-state";
import { drill } from "./chart-model";
import { sourceNavigation } from "./flow-navigation";
import { AllocationChart } from "./charts";
import { SourcesView } from "./sources-view";
import { FundTable } from "./tables";

type Props = ReturnType<typeof useFlowState> & {
  data: FundSummary;
  grouping: ReportingGrouping;
  colors: DashboardChartThemeColors;
  format: Intl.NumberFormat;
  violet: string;
  open: (node: FundNode, valuation: boolean, direction?: FundDirection) => void;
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
  const { t } = useTranslation("reports");

  const { scope, table, allocation, valuations, paths } = state;
  const scopeName =
    scope === "all" ? t("reports:allFunds") : t("reports:cashFunds");
  const nodes = (allocation ? data.allocation : data.sources)[grouping];
  // The existing Sources & Uses expansion key belongs to Account Structure.
  const sourcesKey =
    grouping === "accountStructure" ? "sources" : "sources:" + grouping;
  const storageKey =
    storagePrefix + ":" + scope + ":" + (allocation ? grouping : sourcesKey);
  const path = (side: string) => paths[scope + ":" + side] ?? [];
  const setPath = (side: string, value: string[]) =>
    update({ paths: { ...paths, [scope + ":" + side]: value } });
  const allocationDrill = drill(nodes, path(grouping));
  const breadcrumbs = (side: string, label: string) => {
    const { ancestors } = drill(nodes, path(side));
    if (!ancestors.length) return null;
    const ids = ancestors.map((n) => n.id);
    return (
      <Group gap="xs">
        <Button
          size="compact-xs"
          variant="subtle"
          leftSection={<IconArrowUp size={14} />}
          onClick={() => setPath(side, ids.slice(0, -1))}
        >
          {t("reports:up")}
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
          aria-label={t("reports:flowBreakdown")}
          value={allocation ? "allocation" : "sources"}
          onChange={(v) => update({ allocation: v === "allocation" })}
          data={[
            { label: t("reports:sourcesUses"), value: "sources" },
            { label: t("reports:allocation"), value: "allocation" },
          ]}
        />
        <SegmentedControl
          size="sm"
          aria-label={t("reports:flowView")}
          value={table ? "table" : "chart"}
          onChange={(v) => update({ table: v === "table" })}
          data={[
            { label: t("reports:chart"), value: "chart" },
            { label: t("reports:table"), value: "table" },
          ]}
        />
      </Group>
      {table ? (
        <FundTable
          key={storageKey}
          {...{
            nodes,
            summary: data,
            scope,
            allocation,
            storageKey,
            format,
            onOpen: open,
          }}
        />
      ) : allocation ? (
        <>
          <Switch
            checked={valuations}
            onChange={(e) => update({ valuations: e.currentTarget.checked })}
            label={t("reports:includeGains")}
            color="violet"
            size="sm"
          />
          {breadcrumbs(grouping, t("reports:allAccounts"))}
          <AllocationChart
            {...{ colors, format, violet, valuations, scope }}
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
          <Text size="xs" c="dimmed">
            {t("reports:flowHelp")}
          </Text>
        </>
      ) : (
        <SourcesView
          {...{
            scope,
            scopeName,
            colors,
            format,
            violet,
            open,
            data,
            grouping,
          }}
          {...sourceNavigation(state, update, nodes, grouping)}
        />
      )}
    </Stack>
  );
}
