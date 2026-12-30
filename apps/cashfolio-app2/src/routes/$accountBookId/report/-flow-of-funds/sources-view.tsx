import { useTranslation } from "react-i18next";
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
import { focusGroup, navigateGroup } from "./flow-navigation";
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
  const { t, i18n } = useTranslation("reports");

  const { ref, width } = useElementSize();
  const graph = buildRibbons(
    data,
    inDetail ? "detail" : mode,
    paths,
    t,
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
      {(inDetail || focus) && (
        <Group justify="space-between" gap="xs">
          <FlowBreadcrumbs
            {...{ graph, scopeName, paths, onPaths, onDetail }}
            format={chart.format}
          />
          {inDetail && !focus && (
            <Group gap="md">
              <Text size="sm" fw={500} c="var(--mantine-color-green-text)">
                {t("reports:gainAmount", {
                  amount: chart.format.format(graph.gains),
                })}
              </Text>
              <Text size="sm" fw={500} c="var(--mantine-color-red-text)">
                {t("reports:lossAmount", {
                  amount: chart.format.format(graph.losses),
                })}
              </Text>
              <Text size="sm" fw={600} c="var(--mantine-color-violet-text)">
                {t("reports:netAmount", {
                  amount: chart.format.format(graph.displayedChange),
                })}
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
          scope={inDetail ? t("reports:gainsLosses") : scopeName}
          onOpen={activate}
          onFocus={(item) => onPaths(focusGroup(paths, item))}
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
