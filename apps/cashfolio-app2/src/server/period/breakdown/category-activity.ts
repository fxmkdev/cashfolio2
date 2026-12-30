import type { BreakdownNodeKind } from "../../../shared/reporting/breakdown-hierarchy";
import type { EquityBooking } from "../../accounts/equity/bookings.server";
import {
  resolveGroupPathToRoot,
  type PeriodGroupNode,
} from "./period-breakdown-state";

export type CategoryActivity = Pick<
  EquityBooking,
  "accountId" | "accountName" | "accountGroupId" | "equityAccountSubtype"
>;

export type AccountActivity = Omit<CategoryActivity, "equityAccountSubtype">;

export function activeRows(
  bookings: AccountActivity[],
  groupById: Map<string, PeriodGroupNode>,
) {
  const rows = new Map<
    string,
    {
      id: string;
      name: string;
      kind: BreakdownNodeKind;
      parentId: string | undefined;
    }
  >();
  // Activity is independent of whether a rate was available for the booking.
  for (const { accountId, accountName, accountGroupId } of bookings) {
    const id = `account:${accountId}`;
    if (rows.has(id)) continue;
    rows.set(id, {
      id,
      name: accountName,
      kind: "account",
      parentId: accountGroupId ? `group:${accountGroupId}` : undefined,
    });
    if (!accountGroupId) continue;
    for (const group of resolveGroupPathToRoot({
      groupId: accountGroupId,
      groupById,
    })) {
      const groupId = `group:${group.id}`;
      if (rows.has(groupId)) break;
      rows.set(groupId, {
        id: groupId,
        name: group.name,
        kind: "group",
        parentId: group.parentGroupId
          ? `group:${group.parentGroupId}`
          : undefined,
      });
    }
  }
  return rows.values();
}
