import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";

export function isLedgerPeriodFilterAvailable(account: {
  type: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
}) {
  return (
    account.type === AccountType.BALANCE ||
    (account.type === AccountType.EQUITY &&
      account.equityAccountSubtype !== EquityAccountSubtype.OPENING_BALANCES)
  );
}
