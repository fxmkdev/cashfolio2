import { useTranslation } from "react-i18next";
import { Button, Stack, Text, Title } from "@mantine/core";
import type { ColDef } from "ag-grid-enterprise";
import { useMemo } from "react";
import { DataGrid } from "@/components/grid/data-grid";
import type { AccountGainLossSourceRow } from "@/shared/reporting/gain-loss-reconciliation";
import { formatUtcDateForLocale } from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
} from "@/shared/units/unit-format";

type SourceGridProps = {
  rows: AccountGainLossSourceRow[];
  referenceCurrency: string;
  onOpenTransaction: (transactionId: string) => void;
};

export function GainLossSourceGrid({
  rows,
  referenceCurrency,
  onOpenTransaction,
  fallbackDescription = "—",
}: SourceGridProps & { fallbackDescription?: string }) {
  const { t } = useTranslation("reports");

  const locale = useUserLocale();
  const columns = useMemo<ColDef<AccountGainLossSourceRow>[]>(() => {
    const formatter = createDisplayNumberFormatter({
      locale,
      style: "currency",
      currency: referenceCurrency,
      decimals: getCurrencyDecimals(referenceCurrency),
    });
    return [
      {
        field: "date",
        headerName: t("reports:date"),
        initialWidth: 140,
        valueFormatter: ({ value }) =>
          formatUtcDateForLocale(new Date(value), locale),
      },
      {
        field: "description",
        headerName: t("reports:description"),
        wrapText: true,
        autoHeight: true,
        valueFormatter: ({ value }) => value ?? fallbackDescription,
        initialFlex: 1,
        minWidth: 160,
      },
      {
        field: "amount",
        headerName: t("reports:amountCurrency", {
          currency: referenceCurrency,
        }),
        initialWidth: 180,
        valueFormatter: ({ value }) => formatter.format(value),
      },
      {
        colId: "transaction",
        headerName: t("reports:transaction"),
        initialWidth: 200,
        cellRenderer: ({ data }: { data?: AccountGainLossSourceRow }) =>
          data ? (
            <Button
              variant="subtle"
              size="xs"
              onClick={() => onOpenTransaction(data.transactionId)}
            >
              {t("reports:openTransaction")}
            </Button>
          ) : null,
      },
    ];
  }, [t, locale, referenceCurrency, onOpenTransaction, fallbackDescription]);
  return (
    <DataGrid
      containerStyle={{ height: 240 }}
      rowData={rows}
      columnDefs={columns}
    />
  );
}

export function RecordedGainLoss(props: SourceGridProps) {
  const { t } = useTranslation("reports");
  if (!props.rows.length) return null;
  return (
    <Stack gap="sm">
      <Title order={5}>{t("reports:adjustments")}</Title>
      <Text size="xs" c="dimmed">
        {t("reports:adjustmentsHelp")}
      </Text>
      <GainLossSourceGrid {...props} />
    </Stack>
  );
}
