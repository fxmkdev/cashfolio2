import {
  useComputedColorScheme,
  useMantineTheme,
  VisuallyHidden,
} from "@mantine/core";
import type { AgCartesianChartOptions } from "ag-charts-community";
import { useEffect, useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  activateRangeButton,
  getRangeButtons,
  scheduleRangeApplication,
  type HistoryChart,
} from "@/components/charts/history-range-buttons";
import { getHistoryRangeControlStyles } from "@/components/charts/history-range-styles";
import { LocalizedChart } from "@/components/charts/localized-chart";
import type { Lookback } from "./chart-range";
import type { useLookback } from "./use-lookback";

export type ChartLookback = Pick<
  ReturnType<typeof useLookback>,
  "presets" | "shown" | "target"
> & {
  onChange: (value: Lookback) => void;
};

export function LookbackChart({
  options,
  range,
}: {
  options: AgCartesianChartOptions;
  range?: ChartLookback;
}) {
  if (!range) return <LocalizedChart options={options} />;
  return <ContextChart options={options} range={range} />;
}

async function syncPreset(
  chart: HistoryChart,
  index: number,
  count: number,
  label: string,
  syncing: RefObject<boolean>,
) {
  const container = chart.getOptions().container;
  if (!label || !(container instanceof HTMLElement)) return false;
  // AG keeps the last menu choice even if the request failed. Clicking
  // a hidden desktop button would open the menu instead of selecting it.
  const dropdown = container.querySelector<HTMLElement>(
    ".ag-charts-range-buttons--dropdown .ag-charts-toolbar__button",
  );
  if (dropdown?.getClientRects().length) {
    const text = dropdown.querySelector(".ag-charts-toolbar__label");
    if (!text) return false;
    if (text.textContent !== label) text.textContent = label;
    dropdown.setAttribute("aria-label", label);
    return true;
  }
  const buttons = getRangeButtons(chart);
  const preset = buttons[index];
  if (
    buttons.length !== count ||
    !preset?.enabled ||
    !preset.button.getClientRects().length ||
    preset.button.textContent !== label
  )
    return false;
  if (preset.active) return true;
  // AG reports programmatic button clicks as user interactions too.
  syncing.current = true;
  try {
    return activateRangeButton(chart, preset.button);
  } finally {
    syncing.current = false;
  }
}

function ContextChart({
  options,
  range,
}: {
  options: AgCartesianChartOptions;
  range: ChartLookback;
}) {
  const theme = useMantineTheme();
  const isDarkMode = useComputedColorScheme() === "dark";
  const { t } = useTranslation("reports");
  const chartRef = useRef<HistoryChart | null>(null);
  const syncing = useRef(false);
  const resync = useRef<(() => void) | null>(null);
  const { presets, shown, target, onChange } = range;
  const index = presets.findIndex((preset) => preset.size === shown);
  const label = presets[index]?.label;

  useEffect(() => {
    let cancel: (() => void) | undefined;
    const sync = () => {
      cancel?.();
      cancel = scheduleRangeApplication(chartRef, (chart) =>
        syncPreset(chart, index, presets.length, label, syncing),
      );
    };
    resync.current = sync;
    sync();
    const container = chartRef.current?.getOptions().container;
    const observer = new ResizeObserver(sync);
    if (container instanceof HTMLElement) observer.observe(container);
    return () => {
      resync.current = null;
      observer.disconnect();
      cancel?.();
    };
  });

  const name = t("historyRange");
  const chart: AgCartesianChartOptions = {
    ...options,
    locale: {
      localeText: {
        ariaLabelRangesToolbar: name,
        toolbarRangeSelectRange: label,
      },
    },
    ranges: {
      enabled: true,
      ...getHistoryRangeControlStyles({ theme, isDarkMode }),
      buttons: presets.map(({ label, value, size }) => ({
        label,
        enabled: true,
        value: ({ source }) => {
          if (source === "user-interaction" && !syncing.current) {
            if (size !== target) onChange(value);
            // Repeating a pending or failed choice does not cause a render.
            else resync.current?.();
          }
          // The app pages and slices the verified rows. Always display the
          // entire supplied category domain, including the selected period.
          return [undefined, undefined];
        },
      })),
    },
    zoom: { enabled: false },
    navigator: { enabled: false },
  };
  return (
    <>
      <LocalizedChart ref={chartRef} options={chart} />
      <VisuallyHidden aria-live="polite">
        {name} · {label}
      </VisuallyHidden>
    </>
  );
}
