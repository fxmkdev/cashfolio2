import type { BookingPeriodBounds } from "@/shared/transactions/transaction-period";
import { transactionLimit } from "@/shared/resources/resource-limits";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import type { LedgerSearch } from "../-ledger/page-types";
import { getStatementImportSuccessLedgerSearch } from "./page-controller";

export async function submitImport({
  transactions,
  period,
  periodBounds,
  create,
  openLedger,
}: {
  transactions: TransactionMutationValues[];
  period?: string;
  periodBounds?: BookingPeriodBounds;
  create: () => Promise<{ id: string }[]>;
  openLedger: (search: LedgerSearch) => Promise<void>;
}) {
  const limit = transactionLimit(transactions);
  if (limit) throw { code: "importLimit", limit };
  const createdTransactions = await create();
  if (
    !Array.isArray(createdTransactions) ||
    createdTransactions.length !== transactions.length ||
    !createdTransactions.every(
      (item) => typeof item?.id === "string" && item.id.trim().length > 0,
    ) ||
    new Set(createdTransactions.map((item) => item.id)).size !==
      transactions.length
  )
    throw new Error("Missing import confirmation");

  return async () => {
    const search = getStatementImportSuccessLedgerSearch({
      selectedPeriodValue: period,
      periodBounds,
      transactions,
      createdTransactions,
    });
    await openLedger(search);
  };
}
