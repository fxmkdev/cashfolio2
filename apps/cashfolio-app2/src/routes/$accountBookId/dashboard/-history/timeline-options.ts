import type {
  AgBarSeriesOptions,
  AgCartesianChartOptions,
} from "ag-charts-community";
import { Temporal } from "@/shared/temporal";
import { startOfUnit } from "@/shared/reporting/calendar-range";
import type { Calendar } from "./chart-range";

export function timelineOptions(
  options: AgCartesianChartOptions,
  calendar: Calendar,
  accent: string,
  locale: string,
  balance = options.series?.[0].type === "area",
): AgCartesianChartOptions {
  const { unit, first, end, report } = calendar;
  const monthly = unit === "months";
  const key = monthly ? "month" : "year";
  const from = new Date(report.from);
  const to = new Date(
    Temporal.PlainDate.from(report.to).add({ days: 1 }).toString(),
  );
  const data = options.data?.map((point) => {
    const start = startOfUnit(
      Temporal.PlainDate.from(point.periodEndDate.slice(0, 10)),
      unit,
    );
    const startDate = new Date(start.toString()),
      endDate = new Date(start.add({ [unit]: 1 }).toString());
    const center = new Date((startDate.valueOf() + endDate.valueOf()) / 2);
    return {
      ...point,
      inReport: startDate < to && endDate > from,
      cumulativeDate: center < from ? from : center > to ? to : center,
      startDate,
      [key]: balance ? point.periodMetricDate : center,
      endExclusive: endDate,
    };
  });
  // Keep the time axis legible even when many years fit in a narrow card.
  const stride = Math.max(1, Math.ceil((data?.length ?? 0) / 12));
  const ticks = data?.filter((_, i) => i % stride === 0).map((p) => p[key]);
  // On a continuous axis AG Charts centers the first bar on x, then lays
  // out the others to its right. Offset the group by half the distance
  // between its outer bar centers, leaving ticks at calendar midpoints.
  const columns =
    options.series?.filter((s) => s.type === "bar" && !s.stacked).length ?? 0;
  if (columns > 1 && data?.length) {
    const spacing =
      data.length === 1
        ? +data[0].endExclusive - +data[0].startDate
        : data
            .slice(1)
            .reduce(
              (step, p, i) => Math.min(step, +p[key] - +data[i][key]),
              Infinity,
            );
    const offset = (spacing * (columns - 1)) / (2 * columns);
    for (const row of data) row[key] = new Date(+row[key] - offset);
  }
  const min = new Date(first.toString());
  const max = new Date(end.toString());
  const tickLabel = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: monthly ? "short" : undefined,
  });
  const axis = {
    min,
    label: {
      rotation: 0,
      formatter: ({ value }: { value: Date | number }) =>
        tickLabel.format(value),
    },
    crossLines: [
      ...[from, to].map((value) => ({
        type: "line" as const,
        value,
        stroke: accent,
        strokeWidth: 1.5,
      })),
      {
        type: "range" as const,
        range: [from, to] as [Date, Date],
        fill: accent,
        fillOpacity: 0.12,
        stroke: accent,
        strokeWidth: 1,
      },
    ],
  };
  return {
    ...options,
    data,
    series: options.series?.map((series) => {
      if (series.type === "line" && series.yKey === "cumulativeValue")
        return { ...series, xKey: "cumulativeDate" };
      if (series.type !== "bar") return series;
      const { itemStyler } = series;
      // AG Charts computes a time-axis bar's width from adjacent x values.
      // Give a lone bar an interval without creating a second value, tick or action.
      const single = data?.length === 1 ? data[0] : undefined;
      const spacing = single && +single.endExclusive - +single.startDate;
      return {
        ...series,
        ...(single && {
          data: [
            single,
            { [key]: new Date(+single[key] + spacing), [series.yKey]: null },
          ],
        }),
        itemStyler(params) {
          return {
            ...itemStyler?.(params),
            fillOpacity: params.datum.inReport ? 0.88 : 0.5,
          };
        },
      } satisfies AgBarSeriesOptions;
    }),
    axes: {
      ...options.axes,
      x: {
        ...axis,
        type: "time",
        nice: false,
        max,
        interval: { values: ticks },
      },
    },
  };
}
