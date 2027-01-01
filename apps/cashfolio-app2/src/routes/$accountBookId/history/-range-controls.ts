import type { AgRangesButton } from "ag-charts-community";
import { fromUtcPlainDate, toUtcPlainDate } from "@/shared/temporal-adapters";
import type { HistoryPeriodMode } from "./-page-types";

const durations = {
  "6M": { months: 6 },
  "1Y": { years: 1 },
  "3Y": { years: 3 },
  "5Y": { years: 5 },
  "10Y": { years: 10 },
};
export type HistoryPreset = keyof typeof durations | "All";

export function historyPresetStart(
  label: Exclude<HistoryPreset, "All">,
  end: Date,
) {
  return fromUtcPlainDate(toUtcPlainDate(end).subtract(durations[label]));
}

export function historyPresets(mode: HistoryPeriodMode): HistoryPreset[] {
  return mode === "year"
    ? ["3Y", "5Y", "10Y", "All"]
    : ["6M", "1Y", "3Y", "All"];
}

export function getHistoryRangeButtons(
  periodMode: HistoryPeriodMode,
  onPreset?: (preset: HistoryPreset) => void,
  labels?: Record<HistoryPreset, string>,
): AgRangesButton[] {
  return historyPresets(periodMode).map((label): AgRangesButton => ({
    label: labels?.[label] ?? label,
    // AG Charts' built-in intervals use local dates and can roll past month-end.
    value: ({ start, end, source }) => {
      // Selecting a preset at the current dates doesn't fire a zoom event.
      if (source === "user-interaction") onPreset?.(label);
      return [
        label === "All" ? start : historyPresetStart(label, new Date(end)),
        end,
      ];
    },
  }));
}

export function getDefaultRangeButtonLabel(
  periodMode: HistoryPeriodMode,
): HistoryPreset {
  return periodMode === "year" ? "5Y" : "1Y";
}
