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

export function RecordedGainLoss({
  rows,
  referenceCurrency,
  onOpenTransaction,
}: {
  rows: AccountGainLossSourceRow[];
  referenceCurrency: string;
  onOpenTransaction: (transactionId: string) => void;
}) {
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
        width: 140,
        valueFormatter: ({ value }) =>
          formatUtcDateForLocale(new Date(value), locale),
      },
      {
        field: "description",
        headerName: t("reports:description"),
        flex: 1,
        minWidth: 160,
      },
      {
        field: "amount",
        headerName: t("reports:amountCurrency", {
          currency: referenceCurrency,
        }),
        width: 180,
        valueFormatter: ({ value }) => formatter.format(value),
      },
      {
        colId: "transaction",
        headerName: t("reports:transaction"),
        width: 170,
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
  }, [t, locale, referenceCurrency, onOpenTransaction]);
  if (!rows.length) return null;
  return (
    <Stack gap="sm">
      <Title order={5}>{t("reports:adjustments")}</Title>
      <Text size="xs" c="dimmed">
        {t("reports:adjustmentsHelp")}
      </Text>
      <DataGrid
        containerStyle={{ height: 240 }}
        rowData={rows}
        columnDefs={columns}
      />
    </Stack>
  );
}
