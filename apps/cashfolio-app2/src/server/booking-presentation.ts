import { toMoneyNumber, type Money } from "../shared/money";

// Debit and credit follow the original posting sign, even when the ledger
// reverses the sign of the running balance for income or other equity.
function splitDebitCredit(value: Money | null) {
  return {
    debit: value?.gt(0) ? toMoneyNumber(value) : null,
    credit: value?.lt(0) ? toMoneyNumber(value.abs()) : null,
  };
}

export function bookingAmounts({
  value,
  valueInReferenceCurrency,
}: {
  value: Money;
  valueInReferenceCurrency: Money | null;
}) {
  const reference = splitDebitCredit(valueInReferenceCurrency);
  return {
    bookingValue: toMoneyNumber(value),
    exactAmount: value.abs().toFixed(),
    ...splitDebitCredit(value),
    referenceDebit: reference.debit,
    referenceCredit: reference.credit,
  };
}
