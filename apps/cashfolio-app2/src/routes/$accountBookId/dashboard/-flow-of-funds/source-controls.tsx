import { AmountButton } from "../-amount";
import { reportAmount } from "../-amount-format";
import type { RibbonDisplay } from "./figures";
import { useTranslation } from "react-i18next";
import { Anchor, Breadcrumbs, Button, Group, Menu, Text } from "@mantine/core";
import {
  IconArrowUp,
  IconChevronDown,
  IconMinus,
  IconPlus,
} from "@tabler/icons-react";
import {
  directions,
  sideName,
  type FlowGraph,
  type FlowItem,
} from "./chart-model";
import { back, type sourceNavigation } from "./flow-navigation";

// Tiny ribbons and labels that cannot fit in the plot still need a
// keyboard and touch target. Expose the same actions in diagram order.
export function FlowMenu({
  display,
  items,
  activate,
  format,
  detail,
}: {
  items: FlowItem[];
  display: RibbonDisplay;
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
                const toggle = !!item.node?.children.length;
                const Icon = item.expanded ? IconMinus : IconPlus;
                const action = toggle
                  ? item.expanded
                    ? t("reports:collapse")
                    : t("reports:expand")
                  : t("reports:open");
                return (
                  <Menu.Item
                    key={item.id}
                    aria-label={[
                      action,
                      item.label,
                      sideName(side, detail, t),
                      display
                        ? [
                            display.caption,
                            display.tooltip(display.ribbon(item)),
                          ].join(" · ")
                        : format.format(item.amount),
                    ].join(" ")}
                    onClick={() => activate(item)}
                    leftSection={toggle ? <Icon size={14} /> : undefined}
                    rightSection={
                      <Text size="xs" c="dimmed">
                        {display
                          ? display.format(display.ribbon(item), "standard")
                          : format.format(item.amount)}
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
  display,
  scopeName,
  format,
  paths,
  onPaths,
  onDetail,
}: Pick<
  ReturnType<typeof sourceNavigation>,
  "paths" | "onPaths" | "onDetail"
> & {
  graph: FlowGraph;
  display: RibbonDisplay;
  format: Intl.NumberFormat;
  scopeName: string;
}) {
  const { t } = useTranslation("reports");

  const { ancestors } = graph;
  const focus = ancestors.at(-1);
  if (!focus && !graph.detail) return null;
  const scope = () =>
    graph.detail ? onDetail(false) : onPaths({ ...paths, focus: [] });
  return (
    <Group gap="xs">
      <Button
        size="compact-sm"
        variant="subtle"
        leftSection={<IconArrowUp size={14} />}
        onClick={() => (focus ? onPaths(back(paths, graph)) : scope())}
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
            <Anchor
              component="button"
              size="sm"
              onClick={() => onPaths({ ...paths, focus: [] })}
            >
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
              <AmountButton
                detail={[
                  n.label,
                  display?.caption,
                  display
                    ? display.tooltip(display.ribbon(n))
                    : format.format(n.amount),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                {[
                  n.label,
                  display?.caption,
                  display
                    ? display.summary(display.ribbon(n))
                    : reportAmount(format, n.amount, "chart"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </AmountButton>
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
  );
}
