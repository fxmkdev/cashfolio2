import { transactionLimit } from "@/shared/resources/resource-limits";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import type { LedgerSearch } from "../-ledger/page-types";
import { getStatementImportSuccessLedgerSearch } from "./page-controller";

export async function submitImport({
  transactions,
  period,
  create,
  router,
  openLedger,
}: {
  transactions: TransactionMutationValues[];
  period?: string;
  create: () => Promise<{ id: string }[]>;
  router: { invalidate: () => Promise<void> };
  openLedger: (search: LedgerSearch) => Promise<void>;
}) {
  const limit = transactionLimit(transactions);
  if (limit) throw { code: "importLimit", limit };
  const createdTransactions = await create();
  if (
    !Array.isArray(createdTransactions) ||
    createdTransactions.length !== transactions.length ||
    !createdTransactions.every(
      (item) => typeof item?.id === "string" && item.id.length > 0,
    )
  )
    throw new Error("Missing import confirmation");

  return async () => {
    const search = getStatementImportSuccessLedgerSearch({
      selectedPeriodValue: period,
      transactions,
      createdTransactions,
    });
    await router.invalidate();
    await openLedger(search);
  };
}
