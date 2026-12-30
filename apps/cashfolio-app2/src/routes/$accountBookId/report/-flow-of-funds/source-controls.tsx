import { useTranslation } from "react-i18next";
import { Anchor, Breadcrumbs, Button, Group, Menu, Text } from "@mantine/core";
import {
  IconArrowUp,
  IconChevronDown,
  IconChevronRight,
} from "@tabler/icons-react";
import {
  directions,
  sideName,
  type FlowGraph,
  type FlowItem,
} from "./chart-model";
import type { sourceNavigation } from "./flow-navigation";

// Tiny ribbons and labels that cannot fit in the plot still need a
// keyboard and touch target. Expose the same actions in diagram order.
export function FlowMenu({
  items,
  activate,
  format,
  detail,
}: {
  items: FlowItem[];
  activate: (item: FlowItem) => void;
  format: Intl.NumberFormat;
  detail: boolean;
}) {
  const { t } = useTranslation("reports");

  return (
    <Menu position="bottom-end" shadow="md" width="auto" withinPortal>
      <Menu.Target>
        <Button
          size="compact-sm"
          variant="subtle"
          rightSection={<IconChevronDown size={14} />}
        >
          {t("reports:explore")}
        </Button>
      </Menu.Target>
      <Menu.Dropdown
        mah={360}
        maw="calc(100vw - 2rem)"
        style={{ overflowY: "auto" }}
      >
        {directions.map((side) => {
          const group = items.filter(
            (n) => (n.node || n.opensValuation) && n.direction === side,
          );
          if (!group.length) return null;
          return (
            <div key={side}>
              <Menu.Label>{sideName(side, detail, t)}</Menu.Label>
              {group.map((item) => {
                const hasChildren =
                  item.node?.children.length || item.opensValuation;
                return (
                  <Menu.Item
                    key={item.id}
                    aria-label={[
                      t("reports:open"),
                      item.label,
                      sideName(side, detail, t),
                      format.format(item.amount),
                    ].join(" ")}
                    onClick={() => activate(item)}
                    leftSection={
                      hasChildren ? <IconChevronRight size={14} /> : undefined
                    }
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

export function FlowBreadcrumbs({
  graph,
  scopeName,
  format,
  onFocus,
  onDetail,
}: Pick<ReturnType<typeof sourceNavigation>, "onFocus" | "onDetail"> & {
  graph: FlowGraph;
  format: Intl.NumberFormat;
  scopeName: string;
}) {
  const { t } = useTranslation("reports");

  const { ancestors, focus } = graph;
  if (!focus && !graph.detail) return null;
  const scope = () => (graph.detail ? onDetail(false) : onFocus());
  return (
    <Group gap="xs">
      <Button
        size="compact-sm"
        variant="subtle"
        leftSection={<IconArrowUp size={14} />}
        onClick={() => (focus ? onFocus(ancestors.at(-2)) : scope())}
      >
        {t("reports:up")}
      </Button>
      <Breadcrumbs
        styles={{
          breadcrumb: {
            whiteSpace: "normal",
            overflowWrap: "anywhere",
            lineHeight: 1.4,
          },
        }}
      >
        <Anchor component="button" size="sm" onClick={scope}>
          {scopeName}
        </Anchor>
        {graph.detail &&
          (focus ? (
            <Anchor component="button" size="sm" onClick={() => onFocus()}>
              {t("reports:gainsLosses")}
            </Anchor>
          ) : (
            <Text size="sm" fw={600}>
              {t("reports:gainsLosses")}
            </Text>
          ))}
        {focus && (
          <Text size="sm" c="dimmed">
            {sideName(focus.direction, graph.detail, t)}
          </Text>
        )}
        {ancestors.map((n) =>
          n === focus ? (
            <Text key={n.id} size="sm" fw={600}>
              {n.label} · {format.format(n.amount)}
            </Text>
          ) : (
            <Anchor
              key={n.id}
              component="button"
              size="sm"
              onClick={() => onFocus(n)}
            >
              {n.label}
            </Anchor>
          ),
        )}
      </Breadcrumbs>
    </Group>
  );
}
