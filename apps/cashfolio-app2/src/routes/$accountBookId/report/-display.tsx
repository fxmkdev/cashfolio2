import { createContext, useContext, useMemo, useState } from "react";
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

export function useReportDisplay(
  overview: ReportPageViewProps["overview"],
  requested: DisplayUnit | undefined,
  currency: Intl.NumberFormat,
) {
  const { t } = useTranslation("reports");
  return useMemo(() => {
    const coverage = overview.multiYear;
    if (!coverage?.yearCount) return;
    const model = buildPeriodDisplay(overview, requested);
    const dates = new Intl.DateTimeFormat(currency.resolvedOptions().locale, {
      dateStyle: "medium",
      timeZone: "UTC",
    });
    const from = new Date(overview.periodDateRange.from);
    const to = new Date(overview.periodDateRange.to);
    const range = dates.formatRange(from, to);
    const labels = {
      total: t("reports:total"),
      annualAverage: t("reports:annualUnit"),
      monthlyAverage: t("reports:monthlyUnit"),
    };
    const monthly = model.unit === "monthlyAverage";
    const count = monthly ? coverage.monthCount : coverage.yearCount;
    const duration = monthly
      ? t("reports:coveredMonths", { number: count })
      : t("reports:coveredYears", { count });
    const caption = [
      labels[model.unit],
      duration,
      overview.selectedPeriodLabel,
    ].join(" · ");
    const warning = t("reports:partialData");
    function format(figure: Figure) {
      return figure.value === null
        ? "—"
        : currency.format(figure.value) + (figure.issue ? " ⚠" : "");
    }
    function detail(figure: Figure) {
      if (figure.value === null) return t("reports:valuationMissing");
      const amount = currency.format(figure.total);
      const text = monthly
        ? t("reports:overMonths", { amount, number: count })
        : t("reports:overYears", { amount, count });
      return figure.issue ? [text, warning].join(" · ") : text;
    }
    return {
      ...model,
      labels,
      caption,
      range,
      closing: dates.format(to),
      opening: dates.format(from),
      warning,
      format,
      detail,
      totals: t("reports:periodTotals", { period: range }),
      tooltip(figure: Figure) {
        return [format(figure), detail(figure)].join(" · ");
      },
    };
  }, [overview, requested, currency, t]);
}

export function DisplayAmount({
  display,
  figure,
}: {
  display: ReportDisplay;
  figure: Figure;
}) {
  const [opened, setOpened] = useState(false);
  const detail = display.detail(figure);
  const value = display.format(figure);
  return (
    <Tooltip label={detail} opened={opened} multiline maw={280}>
      <UnstyledButton
        aria-label={[display.caption, value, detail].join(" · ")}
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
    cellRenderer: ({ data }: ICellRendererParams<T>) => {
      const amount = data == null ? undefined : figure(data);
      return amount ? <DisplayAmount display={display} figure={amount} /> : "—";
    },
  };
}
