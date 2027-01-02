import type {
  AgAreaSeriesOptions,
  AgLineSeriesOptions,
  AgBarSeriesOptions,
  AgCartesianChartOptions,
} from "ag-charts-community";

// A zero-height bar still needs a visible selected category.
function barAxes(
  { axes, data }: AgCartesianChartOptions,
  xKey: string,
  selected: string | undefined,
  fill: string,
): AgCartesianChartOptions["axes"] {
  if (!selected || !axes?.x) return axes;
  const point = data?.find((p) => p.periodValue === selected);
  const category = point?.[xKey];
  if (!category) return axes;
  return {
    ...axes,
    x: {
      ...axes.x,
      crossLines: [
        ...(axes.x.crossLines ?? []),
        {
          type: "range",
          range: [
            point?.startDate ?? category,
            point?.endExclusive ?? category,
          ],
          fill,
          fillOpacity: 0.09,
        },
      ],
    },
  };
}

// Only actuals are selectable. Keep optional lines and their tooltips intact.
export function interactiveOptions(
  options: AgCartesianChartOptions,
  selected: string | undefined,
  stroke: string,
  onSelect: (period: string) => void,
): AgCartesianChartOptions {
  const series = options.series?.[0];
  if (
    series?.type !== "bar" &&
    series?.type !== "area" &&
    series?.type !== "line"
  )
    return options;
  const listeners = {
    ...series.listeners,
    seriesNodeClick: ({ datum }: { datum: { periodValue: string } }) =>
      onSelect(datum.periodValue),
  };
  if (series.type === "area" || series.type === "line") {
    return {
      ...options,
      series: options.series?.map((item) => {
        if (
          item.type !== series.type ||
          (item.type !== "area" && item.type !== "line")
        )
          return item;
        const marker = item.marker;
        return {
          ...item,
          listeners: {
            ...item.listeners,
            seriesNodeClick: listeners.seriesNodeClick,
          },
          cursor: "pointer",
          nodeClickRange: 12,
          marker: {
            ...marker,
            itemStyler(params) {
              const base = marker?.itemStyler?.(params);
              return params.datum.periodValue === selected
                ? { ...base, stroke, strokeWidth: 3, size: 14 }
                : base;
            },
          },
        } satisfies AgAreaSeriesOptions | AgLineSeriesOptions;
      }),
    };
  }
  return {
    ...options,
    axes: barAxes(options, series.xKey, selected, stroke),
    series: options.series?.map((bar) => {
      if (bar.type !== "bar") return bar;
      return {
        ...bar,
        listeners: {
          ...bar.listeners,
          seriesNodeClick: listeners.seriesNodeClick,
        },
        cursor: "pointer",
        nodeClickRange: "exact",
        itemStyler(params) {
          const base = bar.itemStyler?.(params);
          return params.datum.periodValue === selected
            ? { ...base, stroke, strokeWidth: 3, fillOpacity: 1 }
            : base;
        },
      } satisfies AgBarSeriesOptions;
    }),
  };
}
