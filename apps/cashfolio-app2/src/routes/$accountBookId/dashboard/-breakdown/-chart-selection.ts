import type {
  AgBarSeriesOptions,
  AgCartesianChartOptions,
} from "ag-charts-community";
import type { PeriodBreakdownChartOptions } from "./-breakdown-chart-options";

function hasAxes(
  options: PeriodBreakdownChartOptions,
): options is AgCartesianChartOptions {
  return "axes" in options;
}

function withCategoryBand(
  axes: AgCartesianChartOptions["axes"],
  selected: string,
  fill: string,
): AgCartesianChartOptions["axes"] {
  const key = axes?.y?.type === "category" ? "y" : "x";
  const axis = axes?.[key];
  if (axis?.type !== "category") return axes;
  return {
    ...axes,
    [key]: {
      ...axis,
      crossLines: [
        { type: "range", range: [selected, selected], fill, fillOpacity: 0.09 },
      ],
    },
  };
}

export function withChartSelection(
  options: PeriodBreakdownChartOptions,
  selected?: string,
): PeriodBreakdownChartOptions {
  const { theme } = options;
  const stroke = typeof theme === "object" && theme.params?.foregroundColor;
  if (!selected || typeof stroke !== "string") return options;

  const outline = { stroke, strokeWidth: 3, fillOpacity: 1 };
  const itemStyler = ({ datum }: { datum: { id: string } }) =>
    datum.id === selected ? outline : undefined;

  if (!hasAxes(options)) {
    return {
      ...options,
      series: options.series?.map((series) =>
        series.type === "donut" ? { ...series, itemStyler } : series,
      ),
    };
  }

  return {
    ...options,
    axes: withCategoryBand(options.axes, selected, stroke),
    series: options.series?.map((series) => {
      if (series.type === "waterfall") {
        const { item } = series;
        return {
          ...series,
          item: {
            ...item,
            positive: { ...item?.positive, itemStyler },
            negative: { ...item?.negative, itemStyler },
          },
        };
      }
      if (series.type !== "bar") return series;
      return {
        ...series,
        itemStyler(params) {
          const base = series.itemStyler?.(params);
          return params.datum.id === selected ? { ...base, ...outline } : base;
        },
      } satisfies AgBarSeriesOptions;
    }),
  };
}
