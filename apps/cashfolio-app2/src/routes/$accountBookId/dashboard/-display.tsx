import { displayRangeKey } from "./-selector/-show-as";
import { createContext, useContext, useMemo } from "react";
import { AmountButton } from "./-amount";
import { reportAmount, type AmountContext } from "./-amount-format";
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
    const model = buildPeriodDisplay(
      overview,
      requested ?? (key === "rolling" ? "monthlyAverage" : undefined),
    );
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
    const count = monthly
      ? model.divisor
      : coverage && "partialYears" in coverage && coverage.partialYears
        ? undefined
        : coverage?.yearCount;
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
    function format(figure: Figure, context: AmountContext = "table") {
      return figure.value === null
        ? "—"
        : reportAmount(currency, figure.total, context, figure.divisor) +
            (figure.issue ? " ⚠" : "");
    }
    function overDuration(amount: string) {
      return monthly
        ? t("reports:overMonths", { amount, number: model.divisor })
        : t("reports:overYears", { amount, count });
    }
    function detail(figure: Figure, context: AmountContext = "standard") {
      if (figure.value === null) return t("reports:valuationMissing");
      if (!count) return figure.issue ? warning : "";
      const amount = reportAmount(currency, figure.total, context);
      const text = overDuration(amount);
      return figure.issue ? [text, warning].join(" · ") : text;
    }
    return {
      ...model,
      key,
      labels,
      duration,
      unitLabel,
      caption,
      range,
      closing: dates.format(to),
      opening: dates.format(from),
      warning,
      format,
      detail,
      overDuration,
      comparisonDetail(
        formatter: Intl.NumberFormat,
        value: number,
        total: number,
      ) {
        // Comparison charts and grids format the unrounded numeric quotient.
        const amount = formatter.format(value);
        return model.divisor === 1
          ? amount
          : [amount, overDuration(currency.format(total))].join(" · ");
      },
      totals: t("reports:periodTotals", { period: range }),
      summary(figure: Figure) {
        return [format(figure, "chart"), detail(figure, "chart")]
          .filter(Boolean)
          .join(" · ");
      },
      tooltip(figure: Figure) {
        return [format(figure, "standard"), detail(figure)]
          .filter(Boolean)
          .join(" · ");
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
  const detail = display.tooltip(figure);
  return (
    <AmountButton
      cell={cell}
      detail={detail}
      label={[display.caption, detail].join(" · ")}
    >
      {display.format(figure)}
    </AmountButton>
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
