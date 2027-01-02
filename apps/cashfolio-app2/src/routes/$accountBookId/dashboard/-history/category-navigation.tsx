import { Anchor, Breadcrumbs, Text } from "@mantine/core";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import type { useHistoryView } from "./use-history-view";

type History = ReturnType<typeof useHistoryView>;

export function useCategoryNavigation(history: History) {
  const { view, onChange, snapshot, yearly } = history;
  const { metric } = view;
  // Keep the chosen point through a drill, including while its chart remounts.
  const keepVisibleRange = useRef<(() => void) | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [selected, setSelected] = useState("");
  const pointKey = JSON.stringify([
    snapshot,
    yearly,
    metric,
    history.selectedMetrics,
  ]);
  const [previous, setPrevious] = useState({ view, pointKey });
  if (previous.pointKey !== pointKey || previous.view !== view) {
    setPrevious({ view, pointKey });
    if (
      previous.pointKey !== pointKey ||
      !view.categories ||
      history.pendingReturn
    )
      setSelected("");
  }
  function show(next: HistoryScopeOption[], split: boolean) {
    keepVisibleRange.current?.();
    const current = next.at(-1);
    // The category button disappears on drill. Keep keyboard focus in History.
    if ((current?.value ?? "total") !== view.scope)
      heading.current?.focus({ preventScroll: true });
    onChange({
      metric,
      scope: current?.value ?? "total",
      categories: {
        path: next,
        snapshot,
        breakdown: split && current?.kind !== "account",
      },
    });
  }

  return { heading, selected, setSelected, show, keepVisibleRange };
}

export function CategoryPath({
  history,
  show,
}: {
  history: History;
  show: ReturnType<typeof useCategoryNavigation>["show"];
}) {
  const { t } = useTranslation("reports");
  const {
    path,
    view: { metric },
  } = history;
  if (!path.length) return null;
  return (
    <Breadcrumbs
      styles={{
        root: { flexWrap: "wrap" },
        breadcrumb: { overflowWrap: "anywhere", whiteSpace: "normal" },
      }}
    >
      <Anchor component="button" size="sm" onClick={() => show([], true)}>
        {getHistoryMetricLabel(metric, t)}
      </Anchor>
      {path.map((node, index) =>
        index === path.length - 1 ? (
          <Text key={node.value} size="sm" fw={500}>
            {node.treeLabel ?? node.label}
          </Text>
        ) : (
          <Anchor
            component="button"
            key={node.value}
            size="sm"
            onClick={() => show(path.slice(0, index + 1), true)}
          >
            {node.treeLabel ?? node.label}
          </Anchor>
        ),
      )}
    </Breadcrumbs>
  );
}
