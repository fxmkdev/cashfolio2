import { useDisplay, type ReportDisplay } from "../-display";
import { amountColumn, AmountButton } from "../-amount";
import { reportAmount } from "../-amount-format";
import { moneyDivide, toMoneyNumber } from "@/shared/money";
import { Stack, Text } from "@mantine/core";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
import { createDisplayNumberFormatter } from "@/shared/units/unit-format";
import { useUserLocale } from "@/user-locale-context";
import { difference } from "../-history/yearly-history";
import type { BreakdownGridRow } from "./-breakdown-table-rows";
import type { BreakdownComparison } from "./-use-breakdown-comparisons";

function comparisonDetail(
  format: Intl.NumberFormat,
  total: number,
  display?: ReportDisplay,
) {
  if (!display || display.divisor === 1) return format.format(total);
  return [
    reportAmount(format, total, "standard", display.divisor),
    display.detail(display.amount(total)),
  ].join(" · ");
}

function changeColumn(
  locale: string,
  displayDecimals: number,
  headerName: string,
  headerTooltip: string,
  display?: ReportDisplay,
): ColDef<BreakdownGridRow> {
  const divisor = display?.divisor ?? 1;
  const signed = new Intl.NumberFormat(locale, {
    minimumFractionDigits: displayDecimals,
    maximumFractionDigits: displayDecimals,
    signDisplay: "exceptZero",
  });
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });

  return {
    colId: "change",
    headerName,
    headerTooltip,
    wrapHeaderText: true,
    autoHeaderHeight: true,
    sortable: true,
    sortingOrder: ["desc", "asc", null],
    comparator: (a: number | null, b: number | null, _a, _b, descending) => {
      if (a == null || b == null)
        return (Number(a == null) - Number(b == null)) * (descending ? -1 : 1);
      return Math.abs(a) - Math.abs(b);
    },
    type: "numericColumn",
    minWidth: 110,
    initialFlex: 1,
    maxWidth: 175,
    valueGetter: ({ data }) =>
      data?.value == null || data.baseline == null
        ? null
        : toMoneyNumber(
            moneyDivide(difference(data.value, data.baseline).amount, divisor),
          ),
    valueFormatter: ({ value }) =>
      value == null ? "—" : reportAmount(signed, value),
    cellRenderer: ({
      data,
      valueFormatted,
      eGridCell,
    }: ICellRendererParams<BreakdownGridRow>) => {
      if (data?.value == null || data.baseline == null) return "—";
      const { amount, rate } = difference(data.value, data.baseline);
      return (
        <Stack gap={0} align="flex-end" justify="center" h="100%">
          <AmountButton
            cell={eGridCell}
            detail={
              comparisonDetail(signed, amount, display) +
              (data.partial ? " ⚠" : "")
            }
          >
            <Text span size="sm" lh={1.3}>
              {valueFormatted}
              {data.partial && " ⚠"}
            </Text>
          </AmountButton>
          {rate != null && (
            <Text size="xs" lh={1.3} c="dimmed">
              {percent.format(rate)}
            </Text>
          )}
        </Stack>
      );
    },
  };
}
export function useBreakdownColumns({
  displayDecimals,
  valueHeaderName,
  comparison,
  averageLabel,
  averageTooltip,
}: {
  displayDecimals: number;
  valueHeaderName: string;
  comparison?: BreakdownComparison;
  averageLabel?: string;
  averageTooltip?: string;
}) {
  const display = useDisplay();
  const divisor = display?.divisor ?? 1;
  const locale = useUserLocale();
  const { t } = useTranslation("reports");
  return useMemo<ColDef<BreakdownGridRow>[]>(() => {
    const formatter = createDisplayNumberFormatter({
      locale,
      decimals: displayDecimals,
    });
    const columns: ColDef<BreakdownGridRow>[] = [
      {
        field: "value",
        headerName: valueHeaderName,
        autoHeaderHeight: true,
        wrapHeaderText: true,
        initialWidth: 170,
        flex: averageTooltip || comparison ? 1 : null,
        ...((averageTooltip || comparison) && {
          minWidth: 114,
          maxWidth: 170,
        }),
        type: FORMATTED_NUMERIC_COLUMN,
        ...amountColumn<BreakdownGridRow>(formatter),
        filter: "agNumberColumnFilter",
      },
    ];
    const referenceColumn = (
      field: "average" | "baseline",
      headerName: string,
      headerTooltip: string,
    ): ColDef<BreakdownGridRow> => {
      return {
        field,
        ...(field === "baseline" &&
          divisor !== 1 && {
            valueGetter: ({ data }: { data?: BreakdownGridRow }) =>
              data?.baseline == null
                ? null
                : toMoneyNumber(moneyDivide(data.baseline, divisor)),
          }),
        headerName,
        headerTooltip,
        initialFlex: 1.2,
        minWidth: comparison ? 110 : 130,
        maxWidth: 180,
        wrapHeaderText: true,
        autoHeaderHeight: true,
        type: FORMATTED_NUMERIC_COLUMN,
        filter: "agNumberColumnFilter",
        ...amountColumn<BreakdownGridRow>(formatter, {
          detail: (row) =>
            field === "baseline" && row.baseline != null
              ? comparisonDetail(formatter, row.baseline, display)
              : undefined,
        }),
      };
    };
    if (comparison) {
      columns.push(
        referenceColumn(
          "baseline",
          comparison.label,
          comparison.sharedAverage && averageTooltip
            ? averageTooltip
            : comparison.caption,
        ),
        changeColumn(
          locale,
          displayDecimals,
          t("reports:categoryChange"),
          t("reports:sortChangeHelp"),
          display,
        ),
      );
    }
    if (averageTooltip && averageLabel && !comparison?.sharedAverage)
      columns.push(referenceColumn("average", averageLabel, averageTooltip));
    return columns;
  }, [
    display,
    divisor,
    displayDecimals,
    valueHeaderName,
    comparison,
    averageLabel,
    averageTooltip,
    locale,
    t,
  ]);
}
