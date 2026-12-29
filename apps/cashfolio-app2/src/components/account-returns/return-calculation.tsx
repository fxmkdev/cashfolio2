import { performanceMessage } from "@/shared/reporting/performance-diagnostic";
import { useTranslation } from "react-i18next";
import { Alert, Button, Stack, Text, Title } from "@mantine/core";
import type { ColDef } from "ag-grid-enterprise";
import { DataGrid } from "@/components/grid/data-grid";
import { formatUtcDateForLocale } from "@/shared/date";
import type {
  AccountReturnCashFlow,
  AccountReturnDetails,
  AccountReturnValuation,
} from "@/shared/accounts/account-returns";
import { useUserLocale } from "@/user-locale-context";
import { ReturnValue } from "./return-values";

export function ReturnCalculation({
  data,
  onOpenTransaction,
}: {
  data: AccountReturnDetails;
  onOpenTransaction?: (id: string, date: string) => void;
}) {
  const { t } = useTranslation("reports");

  const locale = useUserLocale();
  const date = (value: string) =>
    formatUtcDateForLocale(new Date(`${value}T00:00:00Z`), locale);
  const money = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: data.referenceCurrency,
  });
  const amount = ({ value }: { value: number | null | undefined }) =>
    value == null ? "—" : money.format(value);
  const valuationColumns: ColDef<AccountReturnValuation>[] = [
    {
      field: "date",
      headerName: t("reports:date"),
      valueFormatter: ({ value }) => date(value),
    },
    {
      field: "kind",
      headerName: t("reports:purpose"),
      valueFormatter: ({ value }) =>
        ({
          opening: t("reports:openingValue"),
          intermediate: t("reports:valuation"),
          closing: t("reports:closingValue"),
        })[value as AccountReturnValuation["kind"]],
    },
    {
      field: "value",
      headerName: t("reports:value", { currency: data.referenceCurrency }),
      valueFormatter: amount,
      type: "numericColumn",
    },
  ];
  const flowColumns: ColDef<AccountReturnCashFlow>[] = [
    {
      field: "date",
      headerName: t("reports:date"),
      valueFormatter: ({ value }) => date(value),
    },
    {
      field: "description",
      valueFormatter: ({ value }) => value || t("reports:capitalFallback"),
      headerName: t("reports:description"),
      initialFlex: 1,
      minWidth: 200,
    },
    {
      field: "amount",
      headerName: t("reports:capitalMovement"),
      type: "numericColumn",
      valueFormatter: amount,
    },
    ...(onOpenTransaction
      ? [
          {
            colId: "transaction",
            headerName: t("reports:transaction"),
            cellRenderer: ({ data: flow }: { data?: AccountReturnCashFlow }) =>
              flow?.transactionId ? (
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() =>
                    onOpenTransaction(flow.transactionId!, flow.date)
                  }
                >
                  {t("reports:openTransaction")}
                </Button>
              ) : null,
          },
        ]
      : [
          {
            field: "transactionId",
            headerName: t("reports:transaction"),
          } as ColDef<AccountReturnCashFlow>,
        ]),
  ];
  return (
    <Stack gap="md">
      <Title order={4}>{data.name}</Title>
      <Text size="sm">
        {t("reports:reportingRange", {
          start: date(data.startDate),
          end: date(data.asOfDate),
        })}
      </Text>
      {data.effectiveStartDate && data.effectiveEndDate ? (
        <Text size="sm">
          {t("reports:investmentSpan", {
            start: date(data.effectiveStartDate),
            end: date(data.effectiveEndDate),
          })}
        </Text>
      ) : null}
      <ReturnValue data={data} basis="cumulative" />
      <ReturnValue data={data} basis="annualized" />
      {data.diagnostics.length ? (
        <Alert title={t("reports:calculationNotes")} color="yellow">
          {[
            ...new Set(
              data.diagnostics.map((item) =>
                item.date
                  ? `${date(item.date)}: ${performanceMessage(item.code, t)}`
                  : performanceMessage(item.code, t),
              ),
            ),
          ].map((message) => (
            <Text size="sm" key={message}>
              {message}
            </Text>
          ))}
        </Alert>
      ) : null}
      <Text size="sm">{t("reports:returnMethod")}</Text>
      <Text size="sm">{t("reports:returnScope")}</Text>
      <Title order={5}>{t("reports:valuations")}</Title>
      <DataGrid
        containerStyle={{ height: 320 }}
        rowData={data.valuations}
        columnDefs={valuationColumns}
      />
      <Title order={5}>{t("reports:capitalMovements")}</Title>
      <Text size="xs" c="dimmed">
        {t("reports:movementHelp")}
      </Text>
      <DataGrid
        containerStyle={{ height: 280 }}
        rowData={data.cashFlows}
        columnDefs={flowColumns}
      />
    </Stack>
  );
}
