import { createHash } from "node:crypto";
import type { Prisma } from "../../.prisma-client/client";

export function readTransactionForEdit(
  tx: Prisma.TransactionClient,
  {
    accountBookId,
    transactionId,
  }: { accountBookId: string; transactionId: string },
) {
  return tx.transaction.findUnique({
    where: { id_accountBookId: { id: transactionId, accountBookId } },
    include: { bookings: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] } },
  });
}

// Use the persisted rows in readTransactionForEdit order, before converting to
// editor fields. Rebooking updates a booking without touching its parent.
export function transactionVersion(
  transaction: NonNullable<Awaited<ReturnType<typeof readTransactionForEdit>>>,
) {
  const state = [
    transaction.accountBookId,
    transaction.id,
    transaction.description,
    transaction.createdAt.toISOString(),
    transaction.updatedAt.toISOString(),
    transaction.bookings.map((b) => [
      b.id,
      b.sortOrder,
      b.accountId,
      b.date.toISOString(),
      b.description,
      b.unit,
      b.currency,
      b.cryptocurrency,
      b.symbol,
      b.tradeCurrency,
      b.value.toFixed(),
    ]),
  ];
  return createHash("sha256").update(JSON.stringify(state)).digest("hex");
}
