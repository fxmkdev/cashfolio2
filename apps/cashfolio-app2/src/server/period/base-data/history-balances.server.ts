import { getEffectivePeriodStart } from "../period-selection";
import { Prisma } from "../../../.prisma-client/client";
import { toMoney, type Money } from "../../../shared/money";
import { timeHistoryOperation } from "../../history-performance.server";
import type { PeriodBaseData } from "./period-base-data-types";

type BalanceRow = { accountId: string; bucket: number; balance: string };

/** Bucket zero precedes the window. Each later bucket starts at its inclusive
 * UTC boundary. Keep both sums in PostgreSQL numeric, including cancellation
 * across buckets with more significant digits than MoneyDecimal arithmetic. */
export async function loadHistoryBalances(
  db: Pick<Prisma.TransactionClient, "$queryRaw">,
  accountBookId: string,
  accountIds: string[],
  holdingIds: Set<string>,
  selections: PeriodBaseData["selection"][],
) {
  const starts = selections.map((selection) =>
    getEffectivePeriodStart(selection).toISOString(),
  );
  const end = selections.at(-1)!.queryEndExclusive.toISOString();
  const rows =
    accountIds.length === 0
      ? []
      : await timeHistoryOperation(
          "db.Booking.historyBalances",
          () =>
            db.$queryRaw<BalanceRow[]>`
      WITH changes AS (
        SELECT "accountId",
               width_bucket(date, ARRAY[${Prisma.join(starts)}]::timestamp[]) AS bucket,
               sum(value) AS delta
        FROM "Booking"
        WHERE "accountBookId" = ${accountBookId}
          AND "accountId" IN (${Prisma.join(accountIds)})
          AND date < ${end}::timestamp
        GROUP BY 1, 2
      )
      SELECT "accountId", bucket,
             sum(delta) OVER (PARTITION BY "accountId" ORDER BY bucket)::text AS balance
      FROM changes
      ORDER BY bucket
    `,
        );

  let index = 0;
  const balances = new Map<string, Money>();
  function advance(bucket: number) {
    while (rows[index]?.bucket === bucket) {
      const row = rows[index++];
      balances.set(row.accountId, toMoney(row.balance));
    }
    return Array.from(balances, ([accountId, rawBalance]) => ({
      accountId,
      rawBalance,
    }));
  }
  let previous = advance(0);
  return selections.map((selection, i) => {
    const initialHoldingBalances = selection.isBeforeAccountBookStart
      ? []
      : previous.filter(({ accountId }) => holdingIds.has(accountId));
    previous = advance(i + 1);
    return { initialHoldingBalances, endOfPeriodRawBalances: previous };
  });
}
