import { performanceMessage } from "@/shared/reporting/performance-diagnostic";
import type { TFunction } from "i18next";
import { GridCellLoading } from "@/components/grid/grid-cell-loading";
import type { ColGroupDef, ICellRendererParams } from "ag-grid-enterprise";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
import type {
  AccountGainLossSummaries,
  AccountGainLossSummary,
} from "@/shared/accounts/account-gain-loss";
import { getCurrencyDecimals } from "@/shared/units/unit-format";
import type { AccountsGridRow } from "../grid/rows";
import { isReferenceCurrencyTotalFooterRow } from "../grid/rows";
import { AccountGainLossHeader } from "./header";

import type { ColDef } from "ag-grid-enterprise";
type GainLossColumnOptions = {
  referenceCurrency: string;
  data?: AccountGainLossSummaries;
  loading: boolean;
};
type GainLossResult = AccountGainLossSummaries["total"];
type ResultFor = (
  row: AccountsGridRow | undefined,
) => GainLossResult | undefined;
type GainLossField = { field: keyof AccountGainLossSummary; label: string };

const gainLossHeaderKeyboard: NonNullable<
  ColGroupDef<AccountsGridRow>["suppressHeaderKeyboardEvent"]
> = ({ event }) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  const header = target.closest<HTMLElement>('[role="columnheader"]');
  const button = header?.querySelector<HTMLButtonElement>("button");
  if (!button) return false;
  if (event.key === "Tab") {
    if (target === header && !event.shiftKey) {
      event.preventDefault();
      button.focus();
      return true;
    }
    if (target === button && event.shiftKey) {
      event.preventDefault();
      header?.focus();
      return true;
    }
  }
  return target === button && ["Enter", " ", "Escape"].includes(event.key);
};

function gainLossTooltip(
  result: GainLossResult | undefined,
  field: keyof AccountGainLossSummary,
  t: TFunction<string>,
) {
  return !result
    ? t("reports:unavailable")
    : !result.applicable
      ? t("reports:notApplicable")
      : result.summary[field] == null
        ? [
            ...new Set(
              result.diagnostics.map((item) =>
                performanceMessage(item.code, t),
              ),
            ),
          ].join(" ")
        : t("reports:holdingTooltip");
}
function renderGainLoss(
  loading: boolean,
  result: GainLossResult | undefined,
  field: keyof AccountGainLossSummary,
  valueFormatted: string | null | undefined,
  t: TFunction<string>,
) {
  return loading ? (
    <GridCellLoading label={t("reports:loadingGainLoss")} />
  ) : result?.summary[field] == null ? (
    "—"
  ) : (
    valueFormatted
  );
}
function buildGainLossChild(
  args: GainLossColumnOptions,
  resultFor: ResultFor,
  { field, label }: GainLossField,
  t: TFunction<string>,
): ColDef<AccountsGridRow> {
  return {
    colId: field,
    headerName: label,
    initialWidth: 140,
    type: FORMATTED_NUMERIC_COLUMN,
    filter: "agNumberColumnFilter",
    context: {
      formattedNumeric: {
        getDisplayDecimals: () => getCurrencyDecimals(args.referenceCurrency),
      },
    },
    valueGetter: ({ data }) => resultFor(data)?.summary[field] ?? null,
    cellStyle: ({ value }) => ({
      color:
        value == null || value === 0
          ? "inherit"
          : value > 0
            ? "var(--mantine-color-green-6)"
            : "var(--mantine-color-red-6)",
    }),
    tooltipValueGetter: ({ data }) =>
      gainLossTooltip(resultFor(data), field, t),
    cellRenderer: ({
      data,
      valueFormatted,
    }: ICellRendererParams<AccountsGridRow>) =>
      renderGainLoss(args.loading, resultFor(data), field, valueFormatted, t),
  };
}
export function buildAccountGainLossColumns(
  args: GainLossColumnOptions,
  t: TFunction<string>,
): ColGroupDef<AccountsGridRow> {
  const fields: GainLossField[] = [
    { field: "totalGainLoss", label: t("reports:total") },
    { field: "realizedGainLoss", label: t("reports:realised") },
    { field: "unrealizedGainLoss", label: t("reports:unrealised") },
  ];
  const byId = new Map(args.data?.rows.map((row) => [row.id, row]));
  const resultFor: ResultFor = (data) =>
    data
      ? isReferenceCurrencyTotalFooterRow(data)
        ? args.data?.total
        : byId.get(data.id)
      : undefined;
  return {
    groupId: "holding-gain-loss",
    headerName: t("reports:sinceStart", { currency: args.referenceCurrency }),
    headerGroupComponentParams: {
      innerHeaderGroupComponent: AccountGainLossHeader,
    },
    suppressHeaderKeyboardEvent: gainLossHeaderKeyboard,
    marryChildren: true,
    children: fields.map((field) =>
      buildGainLossChild(args, resultFor, field, t),
    ),
  };
}
