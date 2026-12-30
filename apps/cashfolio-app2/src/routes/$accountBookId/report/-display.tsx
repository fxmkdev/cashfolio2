import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Tooltip, UnstyledButton } from "@mantine/core";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { useTranslation } from "react-i18next";
import {
  buildPeriodDisplay,
  type DisplayUnit,
} from "@/shared/reporting/period-display";
import type { ReportPageViewProps } from "./-page-view";

type Figure = ReturnType<ReturnType<typeof buildPeriodDisplay>["flow"]>;
export type ReportDisplay = NonNullable<ReturnType<typeof useReportDisplay>>;
export const DisplayContext = createContext<ReportDisplay | undefined>(
  undefined,
);
export function useDisplay() {
  return useContext(DisplayContext);
}

export function reportDates(
  range: { from: string; to: string },
  bookStart: string | null,
) {
  const from = new Date(range.from);
  const start = bookStart ? new Date(bookStart) : from;
  return { from: start > from ? start : from, to: new Date(range.to) };
}

export function displayRangeKey(overview: ReportPageViewProps["overview"]) {
  const kind = overview.selectedGranularity;
  return (
    overview.multiYear?.requestedYears ??
    (kind === "year" || kind === "rolling" ? kind : undefined)
  );
}

export function useReportDisplay(
  overview: ReportPageViewProps["overview"],
  requested: DisplayUnit | undefined,
  currency: Intl.NumberFormat,
) {
  const { t } = useTranslation("reports");
  return useMemo(() => {
    const coverage = overview.multiYear;
    const key = displayRangeKey(overview);
    if (
      !key ||
      coverage?.yearCount === 0 ||
      overview.selectedPeriodLabel === null
    )
      return;
    const model = buildPeriodDisplay(overview, requested);
    const dates = new Intl.DateTimeFormat(currency.resolvedOptions().locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    });
    const { from, to } = reportDates(
      overview.periodDateRange,
      overview.minBookingDate,
    );
    if (from > to) return;
    const range = dates.formatRange(from, to);
    const labels = {
      total: t("reports:total"),
      annualAverage: t("reports:annualUnit"),
      monthlyAverage: t("reports:monthlyUnit"),
    };
    const monthly = model.unit === "monthlyAverage";
    const count = monthly ? model.divisor : coverage?.yearCount;
    const duration = monthly
      ? t("reports:coveredMonths", { number: model.divisor })
      : count
        ? t("reports:coveredYears", { count })
        : undefined;
    const unitLabel = [labels[model.unit], duration]
      .filter(Boolean)
      .join(" · ");
    const caption = [
      unitLabel,
      coverage ? overview.selectedPeriodLabel : range,
    ].join(" · ");
    const warning = t("reports:partialData");
    function format(figure: Figure) {
      return figure.value === null
        ? "—"
        : currency.format(figure.value) + (figure.issue ? " ⚠" : "");
    }
    function detail(figure: Figure) {
      if (figure.value === null) return t("reports:valuationMissing");
      if (!count) return figure.issue ? warning : "";
      const amount = currency.format(figure.total);
      const text = monthly
        ? t("reports:overMonths", { amount, number: model.divisor })
        : t("reports:overYears", { amount, count });
      return figure.issue ? [text, warning].join(" · ") : text;
    }
    return {
      ...model,
      key,
      labels,
      unitLabel,
      caption,
      range,
      closing: dates.format(to),
      opening: dates.format(from),
      warning,
      format,
      detail,
      totals: t("reports:periodTotals", { period: range }),
      tooltip(figure: Figure) {
        return [format(figure), detail(figure)].filter(Boolean).join(" · ");
      },
    };
  }, [overview, requested, currency, t]);
}

export function DisplayAmount({
  cell,
  display,
  figure,
}: {
  display: ReportDisplay;
  figure: Figure;
  cell?: HTMLElement;
}) {
  const [opened, setOpened] = useState(false);
  // AG Grid moves keyboard focus between the cells themselves.
  useEffect(() => {
    if (!cell) return;
    const show = () => setOpened(true);
    const hide = () => setOpened(false);
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    cell.addEventListener("focus", show);
    cell.addEventListener("blur", hide);
    cell.addEventListener("keydown", dismiss);
    return () => {
      cell.removeEventListener("focus", show);
      cell.removeEventListener("blur", hide);
      cell.removeEventListener("keydown", dismiss);
    };
  }, [cell]);
  const detail = display.detail(figure);
  const value = display.format(figure);
  return (
    <Tooltip
      label={detail || display.caption}
      opened={opened}
      multiline
      maw={280}
    >
      <UnstyledButton
        aria-label={[display.caption, display.tooltip(figure)].join(" · ")}
        fz="inherit"
        fw="inherit"
        onFocus={() => setOpened(true)}
        onBlur={() => setOpened(false)}
        onClick={() => setOpened(true)}
        onMouseEnter={() => setOpened(true)}
        onMouseLeave={() => setOpened(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setOpened(false);
        }}
      >
        {value}
      </UnstyledButton>
    </Tooltip>
  );
}

export function displayColumn<T>(
  display: ReportDisplay,
  figure: (row: T) => Figure | undefined,
  label?: string,
): ColDef<T> {
  return {
    headerName: [label, display.caption].filter(Boolean).join(" · "),
    wrapHeaderText: true,
    autoHeaderHeight: true,
    valueGetter: ({ data }) => (data != null ? figure(data)?.value : null),
    valueFormatter: ({ data }) => {
      const amount = data == null ? undefined : figure(data);
      return amount ? display.format(amount) : "—";
    },
    cellRenderer: ({ data, eGridCell }: ICellRendererParams<T>) => {
      const amount = data == null ? undefined : figure(data);
      return amount ? (
        <DisplayAmount cell={eGridCell} display={display} figure={amount} />
      ) : (
        "—"
      );
    },
  };
}
