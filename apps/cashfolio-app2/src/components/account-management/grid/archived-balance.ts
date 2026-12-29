import { AccountType } from "@/.prisma-client/enums";
import type { AccountsGridRow } from "./rows";

interface FilteredNode {
  data?: AccountsGridRow;
  childrenAfterFilter: FilteredNode[] | null;
}

// The grid already projects both groupings and retains filtered descendants
// under collapsed rows. Count accounts individually even when their values offset.
export function countArchivedBalances(node: FilteredNode): number {
  const { data, childrenAfterFilter } = node;
  if (data?.rowType === "account") {
    return data.type === AccountType.BALANCE &&
      !data.isActive &&
      data.balance != null &&
      data.balance !== 0
      ? 1
      : 0;
  }
  let count = 0;
  for (const child of childrenAfterFilter ?? [])
    count += countArchivedBalances(child);
  return count;
}
