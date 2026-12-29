import type { RebookBooking } from "./rebook-targets";

export type BulkActionRow = {
  id: string;
  transactionId: string;
  isOpeningBalancesTransaction: boolean;
  isVirtualCarryOver?: boolean;
};

export type BulkRebookBooking = RebookBooking & { id: string };

export function isBulkActionRowSelectable(row: BulkActionRow | undefined) {
  return !!row && !row.isVirtualCarryOver && !row.isOpeningBalancesTransaction;
}

export function getBulkTransactionIds(rows: BulkActionRow[]) {
  return [...new Set(rows.map((row) => row.transactionId))];
}
