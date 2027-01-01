import type { TFunction } from "i18next";
import type { ReportHistoryBatch } from "./monthly-history";

export type ChartMode = "months" | "years" | "monthContext" | "yearContext";
// Count back from the latest point. Earlier context can differ by metric.
export type ChartRange = { size: number; skip: number };
export type RangeControl = {
  range?: ChartRange;
  onRangeChange: (range?: ChartRange) => void;
};

export function chartBounds(
  points: ReportHistoryBatch["points"],
  bookStart: string,
  mode: ChartMode,
  range?: ChartRange,
) {
  // Ordinary monthly responses may include months before book opening.
  const offset = points.filter(
    (point) => point.periodEndDate.slice(0, 10) < bookStart.slice(0, 10),
  ).length;
  const count = points.length - offset;
  const context = mode === "monthContext" || mode === "yearContext";
  const size = Math.min(count, range?.size ?? count);
  const end = count - (context ? 0 : Math.min(range?.skip ?? 0, count - size));
  return { offset, count, context, start: end - size, end };
}

export function rangePresets(mode: ChartMode, count: number, t: TFunction) {
  if (mode === "yearContext") {
    return Array.from({ length: count - 1 }, (_, index) => ({
      size: index + 2,
      label: t("reports:historyPrior", { count: index + 1 }),
    }));
  }
  if (mode === "monthContext") {
    return [...[3, 6].filter((size) => size < count), count].map((size) => ({
      size,
      label: t("reports:historyMonths", { count: size }),
    }));
  }
  const presets =
    mode === "months"
      ? [
          { size: 3, label: t("chart:threeMonths") },
          { size: 6, label: t("chart:sixMonths") },
          { size: 12, label: t("chart:oneYear") },
          { size: 36, label: t("chart:threeYears") },
        ]
      : [
          { size: 3, label: t("chart:threeYears") },
          { size: 5, label: t("chart:fiveYears") },
          { size: 10, label: t("chart:tenYears") },
        ];
  return [
    ...presets.filter(({ size }) => size < count),
    { size: count, label: t("chart:all") },
  ];
}

export function panRange(
  start: number,
  end: number,
  count: number,
  delta: number,
): ChartRange {
  const size = end - start;
  return {
    size,
    skip: Math.max(0, Math.min(count - size, count - end - delta)),
  };
}
