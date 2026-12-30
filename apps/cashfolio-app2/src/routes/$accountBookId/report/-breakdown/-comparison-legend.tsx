import { _Theme } from "ag-charts-community";
import { Box, Group, Text, UnstyledButton } from "@mantine/core";
import { useMemo, useRef, useState } from "react";
import type { PeriodBreakdownChartDatum } from "./-breakdown-chart-options";
import classes from "../-page-view.module.css";

function colorComparisonRows(data: PeriodBreakdownChartDatum[]) {
  // Match the automatic palette used by the single-series-per-category chart.
  const { palette } = _Theme.getChartTheme("ag-default");
  const fills = palette.fills.filter((fill) => typeof fill === "string");
  return [...data]
    .sort((a, b) => b.amount - a.amount)
    .map((row, index) => ({
      ...row,
      categoryColor: fills[index % fills.length],
    }));
}

export function useComparisonLegend(
  data: PeriodBreakdownChartDatum[],
  scope: string | undefined,
) {
  const rows = useMemo(
    () => (scope ? colorComparisonRows(data) : undefined),
    [scope, data],
  );
  const [selection, setSelection] = useState(() => ({
    scope,
    hidden: new Set<string>(),
  }));
  if (selection.scope !== scope) setSelection({ scope, hidden: new Set() });
  const { hidden } = selection;
  const visible = useMemo(
    () => rows?.filter((row) => !hidden.has(row.id)) ?? data,
    [rows, hidden, data],
  );

  function toggle(id: string) {
    const next = new Set(hidden);
    if (!next.delete(id)) next.add(id);
    setSelection({ scope, hidden: next });
  }

  function isolate(id: string, before = hidden) {
    const others =
      rows?.filter((row) => row.id !== id).map((row) => row.id) ?? [];
    const restore =
      !before.has(id) && others.every((other) => before.has(other));
    setSelection({ scope, hidden: new Set(restore ? [] : others) });
  }

  return {
    visible,
    legend: rows?.length ? { rows, hidden, toggle, isolate } : undefined,
  };
}

export type ComparisonLegendModel = NonNullable<
  ReturnType<typeof useComparisonLegend>["legend"]
>;

export function ComparisonLegend({
  model,
  label,
}: {
  model: ComparisonLegendModel;
  label: string;
}) {
  // A double-click toggles the target once before the browser sends dblclick.
  const beforeClick = useRef(model.hidden);
  return (
    <Group
      role="group"
      aria-label={label}
      justify="center"
      gap="md"
      mt="xs"
      mah={128}
      style={{ overflowY: "auto", rowGap: 2 }}
    >
      {model.rows.map(({ id, label, categoryColor }) => (
        <UnstyledButton
          key={id}
          type="button"
          className={classes.categoryToggle}
          aria-pressed={!model.hidden.has(id)}
          aria-keyshortcuts="Shift+Enter"
          onClick={(event) => {
            if (event.detail > 1) return;
            beforeClick.current = model.hidden;
            if (event.shiftKey) model.isolate(id);
            else model.toggle(id);
          }}
          onDoubleClick={() => model.isolate(id, beforeClick.current)}
        >
          <Box
            component="span"
            w={11}
            h={11}
            bg={categoryColor}
            bdrs="50%"
            style={{ flexShrink: 0 }}
            aria-hidden
          />
          <Text component="span" size="sm">
            {label}
          </Text>
        </UnstyledButton>
      ))}
    </Group>
  );
}
