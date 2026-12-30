import { getLedgerPageData } from "@/server/ledger";
export { isLedgerPeriodFilterAvailable } from "@/shared/accounts/ledger-period";

export function loadLedgerPageData(
  args: {
    accountBookId: string;
    accountId: string;
    period?: string;
  },
  signal?: AbortSignal,
) {
  return getLedgerPageData({ data: args, signal });
}
