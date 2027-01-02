import styles from "./card.module.css";
import {
  useComputedColorScheme,
  useMantineTheme,
  Group,
  Button,
  Text,
  ActionIcon,
  Tooltip,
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
import {
  IconChevronLeft,
  IconChevronRight,
  IconZoomIn,
  IconZoomOut,
} from "@tabler/icons-react";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import {
  sameDates,
  navigatorDates,
  zoomRatio,
  type Viewport,
} from "./chart-range";
import { HistoryFailure } from "./lookback-status";
import type { useLookback } from "./use-lookback";

export type ChartLookback = Pick<
  ReturnType<typeof useLookback>,
  "presets" | "calendar" | "target" | "page"
> & {
  shown: Viewport;
  yearly: boolean;
  locale: string;
  onChange: (value: Viewport) => void;
};

export function LookbackChart({
  options,
  range,
}: {
  options: AgCartesianChartOptions;
  range?: ChartLookback;
}) {
  if (!range)
    return <LocalizedChart className={styles.chart} options={options} />;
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
  if (index < 0) return true;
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

function useRangeSync(range: ChartLookback) {
  const { t } = useTranslation("reports");
  const chartRef = useRef<HistoryChart | null>(null);
  const syncing = useRef(false);
  const resync = useRef<(() => void) | null>(null);

  const { presets, shown, calendar, onChange } = range;
  const presetIndex = presets.findIndex((p) => p.value === shown.preset);
  const label = presets[presetIndex]?.label ?? t("historyCustom");

  const ratioX = zoomRatio(calendar, shown);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef(false);
  const choosingPreset = useRef(false);
  const change = (next: Viewport) => {
    clearTimeout(timer.current);
    pending.current = false;
    onChange(next);
  };
  useEffect(() => {
    pending.current = false;
    return () => clearTimeout(timer.current);
  }, [range.target]);
  useEffect(() => {
    let cancel: (() => void) | undefined;
    const sync = () => {
      cancel?.();
      cancel = scheduleRangeApplication(chartRef, async (chart) => {
        if (pending.current) return true;
        const actual = chart.getState().zoom?.ratioX;
        if (actual?.start !== ratioX.start || actual.end !== ratioX.end) {
          await chart.setState({ ...chart.getState(), zoom: { ratioX } });
          await chart.waitForUpdate();
        }
        return (
          calendar.count === 1 ||
          syncPreset(chart, presetIndex, presets.length, label, syncing)
        );
      });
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
  const listeners: AgCartesianChartOptions["listeners"] = {
    zoom: (event) => {
      if (
        choosingPreset.current ||
        syncing.current ||
        event.source !== "user-interaction" ||
        !event.ratioX
      )
        return;
      if (
        chartRef.current &&
        getRangeButtons(chartRef.current).some((b) => b.active)
      )
        return;
      const { start, end } = event.ratioX;
      pending.current = true;
      clearTimeout(timer.current);
      timer.current = setTimeout(
        () => change(navigatorDates(calendar, start, end)),
        160,
      );
    },
  };
  function choose(next: Viewport) {
    if (syncing.current) return;
    // Compact mode has no visible active button. Its zoom notification
    // belongs to the range click, not a manual navigator move.
    choosingPreset.current = true;
    requestAnimationFrame(() => {
      choosingPreset.current = false;
    });
    if (next.preset !== range.target.preset) change(next);
    resync.current?.();
  }
  return { chartRef, label, listeners, choose };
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
  const { chartRef, label, listeners, choose } = useRangeSync(range);
  const { presets, shown, calendar } = range;
  const { count, index } = calendar;
  const a = index(shown.from),
    b = index(shown.to);
  const name = t("historyRange");
  const chart: AgCartesianChartOptions = {
    ...options,
    loading: range.page.loading,
    overlays: {
      ...options.overlays,
      loading: {
        text: range.yearly ? t("loadingYearly") : t("loadingMonthly"),
      },
    },
    locale: {
      localeText: {
        ariaLabelRangesToolbar: name,
        toolbarRangeSelectRange: label,
      },
    },
    ranges: {
      enabled: count > 1,
      ...getHistoryRangeControlStyles({ theme, isDarkMode }),
      buttons: presets.map(({ value, label, dates }) => ({
        label,
        enabled: true,
        value: ({ source }) => {
          if (source === "user-interaction")
            choose({ ...dates, preset: value });
          // Keep the verified window until the newly requested pages arrive.
          return [
            new Date(calendar.at(a).toString()),
            new Date(calendar.at(b + 1).toString()),
          ];
        },
      })),
    },
    navigator: { enabled: count > 1, miniChart: { enabled: false } },
    zoom: {
      enabled: count > 1,
      axes: "x",
      // The persistent keyboard controls also work on touch and never cover the data.
      buttons: { enabled: false },
      enableAxisDragging: false,
      enableAxisScrolling: false,
      enableDoubleClickToReset: false,
      enableScrolling: false,
      enablePanning: true,
      enableSelecting: false,
      enableTwoFingerZoom: true,
      minVisibleItems: 1,
      autoScaling: { enabled: false },
      onDataChange: { strategy: "preserveDomain" },
    },
    listeners,
  };

  return (
    <div className={styles.chart}>
      <LocalizedChart
        className={styles.canvas}
        ref={chartRef}
        options={chart}
      />
      <div className={styles.feedback}>
        {range.page.loading ? (
          <Button
            size="compact-sm"
            variant="default"
            onClick={() => range.onChange(shown)}
          >
            {t("historyCancel")}
          </Button>
        ) : (
          <HistoryFailure request={range.page} yearly={range.yearly} />
        )}
      </div>
    </div>
  );
}

export function HistoryRangeControls({
  shown,
  calendar,
  locale,
  onChange: change,
  pending,
}: Pick<ChartLookback, "shown" | "calendar" | "locale" | "onChange"> & {
  pending: boolean;
}) {
  const { t } = useTranslation("reports");
  const { report, count, span, index } = calendar;
  const a = index(shown.from),
    b = index(shown.to);
  const dates = (value: Viewport | typeof report) =>
    rangeLabel(
      value.from.endsWith("-01-01") && value.to.endsWith("-12-31")
        ? "years"
        : "months",
      new Date(value.from),
      new Date(value.to),
      locale,
    );
  const direction =
    shown.to < report.from ? " →" : shown.from > report.to ? " ←" : "";
  const controls = [
    {
      label: t("historyEarlier"),
      icon: IconChevronLeft,
      disabled: a === 0,
      dates: span(a - 1, b - 1),
    },
    {
      label: t("historyZoomIn"),
      icon: IconZoomIn,
      disabled: a === b,
      dates: span(a + (a < b ? 1 : 0), b),
    },
    {
      label: t("historyZoomOut"),
      icon: IconZoomOut,
      disabled: a === 0 && b === count - 1,
      dates: span(a ? a - 1 : a, a ? b : b + 1),
    },
    {
      label: t("historyLater"),
      icon: IconChevronRight,
      disabled: b === count - 1,
      dates: span(a + 1, b + 1),
    },
  ];
  return (
    <Group
      className={styles.controls}
      gap="xs"
      data-pending={pending || undefined}
    >
      <Text component="div" size="xs" aria-live="polite" c="dimmed">
        {!sameDates(shown, report) && (
          <>
            {dates(shown)}
            {"  ·  "}
          </>
        )}
        <Text span c="blue" fw={600} inherit>
          {t("historyReport")} · {dates(report)}
          {direction}
        </Text>
        {direction && <> · {t("historyOutside")}</>}
      </Text>
      {count > 1 && (
        <Group gap={2}>
          {controls.map(({ label, icon: Icon, disabled, dates }) => (
            <Tooltip label={label} key={label}>
              <ActionIcon
                aria-label={label}
                disabled={disabled}
                variant="subtle"
                color="gray"
                onClick={() => change(dates)}
              >
                <Icon size={16} />
              </ActionIcon>
            </Tooltip>
          ))}
        </Group>
      )}
    </Group>
  );
}
