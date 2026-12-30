import { Button, Stack, Text } from "@mantine/core";
import { useCallback, useState } from "react";
import { useUserLocale } from "@/user-locale-context";
import { PeriodFilterAction } from "./period-filter-action";
import { useExplicitPeriodFilter } from "./use-explicit-period-filter";
import { parseLedgerExplicitPeriod } from "@/routes/$accountBookId/$accountId/-ledger/page-types";
import { clampLedgerExplicitPeriodToBounds } from "@/routes/$accountBookId/$accountId/-ledger/explicit-period-bounds";
import { parseTransactionsExplicitPeriod } from "@/routes/$accountBookId/transactions/-page-types";
import { clampTransactionsExplicitPeriodToBounds } from "@/routes/$accountBookId/transactions/-explicit-period-bounds";

const maxDate = new Date("2026-10-10T00:00:00Z");
const bookMinDate = new Date("2024-01-08T00:00:00Z");

export function PeriodFilterExample({
  initialPeriod,
  transactions = false,
  available = true,
  bookStart = bookMinDate,
  navigationMinDate = bookStart,
  onPeriodChange,
}: {
  initialPeriod?: string;
  transactions?: boolean;
  available?: boolean;
  bookStart?: Date;
  navigationMinDate?: Date;
  onPeriodChange: (period: string | undefined) => void;
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const changePeriod = useCallback(
    (value: string | undefined) => {
      setPeriod(value);
      onPeriodChange(value);
    },
    [onPeriodChange],
  );
  const { controls, setPeriodFilter } = useExplicitPeriodFilter({
    available,
    period,
    defaultPeriod: transactions ? "2026-10" : undefined,
    locale: useUserLocale(),
    parsePeriod: transactions
      ? parseTransactionsExplicitPeriod
      : parseLedgerExplicitPeriod,
    clampPeriod: transactions
      ? clampTransactionsExplicitPeriodToBounds
      : clampLedgerExplicitPeriodToBounds,
    clampMinDate: bookStart,
    navigationMinDate,
    maxDate,
    allowClear: !transactions,
    onPeriodChange: changePeriod,
  });
  return (
    <Stack align="flex-start">
      {available ? (
        <PeriodFilterAction {...controls} />
      ) : (
        <Text>Filtering unavailable</Text>
      )}
      <Text role="status">{period ?? "No explicit period"}</Text>
      <Button onClick={() => setPeriodFilter("2026-08")}>
        Open August ledger period
      </Button>
    </Stack>
  );
}
