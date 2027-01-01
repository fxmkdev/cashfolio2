import {
  LIFETIME_PRESETS,
  type LifetimePreset,
} from "@/shared/reporting/lifetime-period";
import {
  YEAR_SPANS,
  type YearSpan,
} from "@/shared/reporting/multi-year-period";
import type { DisplayUnit } from "@/shared/reporting/period-display";
import type { ReportPageViewProps } from "../-page-view";

export type DisplayRange =
  LifetimePreset | YearSpan | "months" | "years" | "year" | "rolling";

export function displayRangeKey(overview: ReportPageViewProps["overview"]) {
  const kind = overview.selectedGranularity;
  if (overview.multiYear && "rangeUnit" in overview.multiYear)
    return overview.multiYear.rangeUnit;
  return (
    overview.multiYear?.lifetime ??
    overview.multiYear?.requestedYears ??
    (kind === "year" || kind === "rolling" ? kind : undefined)
  );
}

export function readDisplayUnits(saved: Record<string, unknown>) {
  const showAs: Partial<Record<DisplayRange, DisplayUnit>> = {};
  for (const span of [
    ...YEAR_SPANS,
    ...LIFETIME_PRESETS,
    "year",
    "rolling",
    "months",
    "years",
  ] as const) {
    const unit = saved[span];
    if (
      unit === "total" ||
      (span !== "year" && span !== "rolling" && unit === "annualAverage") ||
      unit === "monthlyAverage"
    )
      showAs[span] = unit;
  }

  return showAs;
}
