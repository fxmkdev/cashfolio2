import { Button, CloseButton, Group, Text } from "@mantine/core";
import { IconChartLine } from "@tabler/icons-react";
import type { AgNodeClickEvent } from "ag-charts-community";
import type { GainsLossesWaterfallDatum } from "../-gains-losses/-gains-losses-waterfall-model";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  hitsCurrentBar,
  type PeriodBreakdownChartOptions,
  type PeriodBreakdownChartDatum,
} from "./-breakdown-chart-options";
import { historyActionLabel, useBreakdownHistory } from "./-history-actions";
import type { BreakdownMetric } from "./-history-destinations";
import { withChartSelection } from "./-chart-selection";

type ChartItem = PeriodBreakdownChartDatum | GainsLossesWaterfallDatum;
type ChartClick = AgNodeClickEvent<"seriesNodeClick", ChartItem>;

export function chartHistoryId(
  datum: ChartItem | undefined,
  itemType?: ChartClick["itemType"],
  x?: unknown,
) {
  if (!datum || itemType === "total" || itemType === "subtotal") return;
  if (
    "kind" in datum &&
    (datum.kind === "other" ||
      (datum.baseline != null && !hitsCurrentBar(datum.amount, x)))
  )
    return;
  return datum.id;
}

function ChartHistoryControl({
  label,
  selectable,
  show,
  clear,
}: {
  label?: string;
  selectable: boolean;
  show: () => void;
  clear?: () => void;
}) {
  const { t } = useTranslation("reports");
  if (!label && !selectable) return null;
  return (
    <Group gap="xs" wrap="nowrap" h={30}>
      {label && (
        <Button
          size="compact-sm"
          variant="light"
          leftSection={<IconChartLine size={15} />}
          miw={0}
          title={label}
          onClick={show}
        >
          {label}
        </Button>
      )}
      {clear ? (
        <CloseButton
          size="sm"
          aria-label={t("reports:clearHistorySelection")}
          onClick={clear}
        />
      ) : (
        selectable && (
          <Text size="xs" c="dimmed" truncate>
            {t("reports:selectHistoryItem")}
          </Text>
        )
      )}
    </Group>
  );
}

export function useChartHistory(
  metric: BreakdownMetric,
  currentId: string,
  options?: PeriodBreakdownChartOptions,
) {
  const { t } = useTranslation("reports");
  const actions = useBreakdownHistory(metric);
  const [selected, select] = useState<{
    options: PeriodBreakdownChartOptions;
    id: string;
  }>();
  if (
    selected &&
    (selected.options !== options || !actions?.resolve(selected.id))
  )
    select(undefined);

  // Keep the canvas and its position stable between the two clicks of a drill.
  const chart = useMemo<PeriodBreakdownChartOptions | undefined>(() => {
    if (!actions || !options) return options;
    return {
      ...withChartSelection(options, selected?.id),
      listeners: {
        ...options.listeners,
        seriesNodeClick: ({ datum, itemType, coordinates }: ChartClick) => {
          const id = chartHistoryId(datum, itemType, coordinates?.x?.value);
          select(id && actions.resolve(id) ? { options, id } : undefined);
        },
      },
    };
  }, [options, actions, selected?.id]);

  const id = selected?.id ?? currentId;
  const destination = actions?.resolve(id);
  const label = destination && historyActionLabel(t, destination);
  const eligible = (item: ChartItem) => actions?.resolve(item.id);
  const selectable =
    actions &&
    (options?.data?.some(eligible) ||
      options?.series?.some((series) => series.data?.some(eligible)));
  const control = actions && options && (
    <ChartHistoryControl
      label={label}
      selectable={!!selectable}
      show={() => actions.show(id)}
      clear={selected ? () => select(undefined) : undefined}
    />
  );
  return { chart, control };
}
