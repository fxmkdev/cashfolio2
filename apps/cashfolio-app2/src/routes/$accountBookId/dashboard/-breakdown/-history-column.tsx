import { ActionIcon, Tooltip } from "@mantine/core";
import { IconChartLine } from "@tabler/icons-react";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { rowActionsColumnProps } from "@/components/grid/row-actions-menu";
import { historyActionLabel, useBreakdownHistory } from "./-history-actions";
import type { BreakdownMetric } from "./-history-destinations";
import classes from "../-page-view.module.css";

export function useHistoryColumn<T extends { id: string }>(
  metric: BreakdownMetric,
) {
  const { t } = useTranslation("reports");
  const actions = useBreakdownHistory(metric);
  return useMemo<ColDef<T>[]>(() => {
    if (!actions) return [];
    return [
      {
        ...rowActionsColumnProps,
        colId: "history",
        pinned: "right",
        cellClass: [rowActionsColumnProps.cellClass, classes.historyCell],
        headerTooltip: t("reports:showHistory"),
        cellRenderer: ({ data, node }: ICellRendererParams<T>) => {
          if (!data) return null;
          const id = node.rowPinned ? "total" : data.id;
          const destination = actions.resolve(id);
          if (!destination) return null;
          const label = historyActionLabel(t, destination);
          return (
            <Tooltip
              label={label}
              events={{ hover: true, focus: true, touch: false }}
              multiline
              maw={320}
            >
              <ActionIcon
                aria-label={label}
                variant="subtle"
                size="sm"
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  actions.show(id);
                }}
              >
                <IconChartLine size={16} />
              </ActionIcon>
            </Tooltip>
          );
        },
      },
    ];
  }, [actions, t]);
}
