import { signedBookingAmount } from "@/shared/transactions/booking-amount";
import { toMoney } from "@/shared/money";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { TFunction } from "i18next";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import {
  getUnitIdentifier,
  getSimpleTransactionUnitIdentifier,
} from "@/shared/accounts/account-utils";
import { getBookingUnitIssue } from "@/shared/transactions/booking-validation";
import { isSystemManagedEquitySubtype } from "@/shared/accounts/system-managed-equity-subtypes";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
  getUnitDisplayDecimals,
} from "@/shared/units/unit-format";
import { DEFAULT_USER_LOCALE } from "@/user-locale";
import {
  createDateInputValueFromUtcDay,
  isSameUtcDay,
  parseUtcDayDate,
} from "@/shared/date";
import type { LedgerAccount } from "./page-types";

export type LedgerAccountKindBadgeProps = {
  label: string;
  color: "green" | "red" | "yellow" | "gray";
  variant: "filled" | "light";
};

export function getLedgerAccountKindBadgeProps(
  t: TFunction<"transactions">,
  account: {
    type: AccountType;
    equityAccountSubtype: EquityAccountSubtype | null;
  },
): LedgerAccountKindBadgeProps {
  if (account.type === AccountType.BALANCE) {
    return { label: t("common:account"), color: "gray", variant: "light" };
  }
  if (account.equityAccountSubtype === EquityAccountSubtype.INCOME) {
    return {
      label: t("transactions:incomeCategory"),
      color: "green",
      variant: "filled",
    };
  }
  if (account.equityAccountSubtype === EquityAccountSubtype.EXPENSE) {
    return {
      label: t("transactions:expenseCategory"),
      color: "red",
      variant: "filled",
    };
  }
  if (isSystemManagedEquitySubtype(account.equityAccountSubtype)) {
    return {
      label:
        account.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS
          ? t("transactions:systemCategory")
          : t("transactions:systemAccount"),
      color: "yellow",
      variant: "light",
    };
  }

  return { label: t("navigation:accounts"), color: "gray", variant: "light" };
}

export function getUnitLabel(account: {
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
}): string | null {
  if (!account.unit) return null;
  switch (account.unit) {
    case Unit.CURRENCY:
      return account.currency;
    case Unit.SECURITY:
      return account.symbol;
    case Unit.CRYPTOCURRENCY:
      return account.cryptocurrency;
  }
}

type BalanceFormatterAccount = Pick<
  LedgerAccount,
  "unit" | "currency" | "cryptocurrency" | "symbol" | "tradeCurrency"
>;

export function createLedgerBalanceFormatter(
  account: BalanceFormatterAccount,
  locale = DEFAULT_USER_LOCALE,
) {
  if (account.unit === Unit.CURRENCY && account.currency) {
    const currencyFormatter = createDisplayNumberFormatter({
      locale,
      style: "currency",
      currency: account.currency,
      decimals: getCurrencyDecimals(account.currency),
    });

    return (value: number) => currencyFormatter.format(value);
  }

  const numberFormatter = createDisplayNumberFormatter({
    locale,
    decimals: getUnitDisplayDecimals({
      unit: account.unit,
      currency: account.currency,
      cryptocurrency: account.cryptocurrency,
    }),
  });
  const unitLabel = getUnitLabel(account);

  return (value: number) => {
    const formattedValue = numberFormatter.format(value);
    return unitLabel ? `${formattedValue} ${unitLabel}` : formattedValue;
  };
}

export function createCurrentAccountLabel(account: LedgerAccount): string {
  return account.name;
}

export function getSimpleTransactionDisabledReason(
  t: TFunction<"transactions">,
  args: {
    account: LedgerAccount;
    currentSimpleUnitIdentifier: string | null;
    simpleCounterAccountOptionsLength: number;
  },
): string | null {
  const {
    account,
    currentSimpleUnitIdentifier,
    simpleCounterAccountOptionsLength,
  } = args;

  if (account.type !== AccountType.BALANCE) {
    return t("transactions:simpleBalance");
  }
  if (!currentSimpleUnitIdentifier) {
    return t("transactions:simpleUnit");
  }
  if (simpleCounterAccountOptionsLength === 0) {
    return t("transactions:simpleNone");
  }
  return null;
}

type SimpleDirection = "DEBIT" | "CREDIT";

type EditTransactionBooking = {
  date?: string;
  account?: string;
  description?: string;
  unit?: Unit;
  currency?: string;
  cryptocurrency?: string;
  symbol?: string;
  tradeCurrency?: string;
  debit?: string;
  credit?: string;
};

export type EditTransactionData = {
  description?: string;
  bookings?: EditTransactionBooking[];
};

export type SimpleTransactionEditInitialValues = {
  date: Date;
  description: string;
  counterAccountId: string;
  amount: string;
  direction: SimpleDirection;
};

export type SimpleTransactionEditState =
  | {
      eligible: true;
      disabledReason: null;
      initialValues: SimpleTransactionEditInitialValues;
    }
  | {
      eligible: false;
      disabledReason: string;
      initialValues: null;
    };

function ineligible(disabledReason: string): SimpleTransactionEditState {
  return {
    eligible: false,
    disabledReason,
    initialValues: null,
  };
}

function getBookingUnitIdentifier(
  booking: EditTransactionBooking,
): string | null {
  if (!booking.unit || getBookingUnitIssue(booking)) return null;
  return getUnitIdentifier({ ...booking, unit: booking.unit });
}

function simpleBookingDate(bookings: EditTransactionBooking[]) {
  if (bookings.length !== 2) {
    return ineligible("Simple edit requires exactly two bookings.");
  }

  const [first, second] = bookings;
  const firstUnitIdentifier = getBookingUnitIdentifier(first);
  const secondUnitIdentifier = getBookingUnitIdentifier(second);
  if (!firstUnitIdentifier || !secondUnitIdentifier) {
    return ineligible("Simple edit requires complete booking unit data.");
  }
  if (firstUnitIdentifier !== secondUnitIdentifier) {
    return ineligible(
      "Simple edit requires both bookings to use the same unit.",
    );
  }

  if (
    (first.description ?? "").trim() !== "" ||
    (second.description ?? "").trim() !== ""
  ) {
    return ineligible(
      "Simple edit only supports transactions with empty booking descriptions.",
    );
  }

  if (!first.date || !second.date) {
    return ineligible("Simple edit requires both bookings to have a date.");
  }
  const firstDate = parseUtcDayDate(first.date);
  const secondDate = parseUtcDayDate(second.date);
  if (!firstDate || !secondDate) {
    return ineligible("Simple edit requires valid booking dates.");
  }
  if (!isSameUtcDay(firstDate, secondDate)) {
    return ineligible(
      "Simple edit requires both bookings to have the same date.",
    );
  }

  return firstDate;
}

function preservesSecurityMetadata(
  currentBooking: EditTransactionBooking,
  counterBooking: EditTransactionBooking,
  accounts: AccountOption[] | undefined,
) {
  if (currentBooking.unit !== Unit.SECURITY) return true;
  const current = accounts?.find(
    (option) => option.value === currentBooking.account,
  );
  const counter = accounts?.find(
    (option) => option.value === counterBooking.account,
  );
  const other = counter?.type === AccountType.EQUITY ? current : counter;
  return (
    current?.unit === Unit.SECURITY &&
    other?.unit === Unit.SECURITY &&
    current.symbol === currentBooking.symbol &&
    other.symbol === counterBooking.symbol &&
    current.tradeCurrency === currentBooking.tradeCurrency &&
    other.tradeCurrency === counterBooking.tradeCurrency
  );
}

export function deriveSimpleTransactionEditState(args: {
  transaction: EditTransactionData;
  accounts?: AccountOption[];
  currentAccountId: string;
}): SimpleTransactionEditState {
  const bookings = args.transaction.bookings ?? [];

  const firstDate = simpleBookingDate(bookings);
  if (!(firstDate instanceof Date)) return firstDate;

  const currentBookings = bookings.filter(
    (booking) => booking.account === args.currentAccountId,
  );
  if (currentBookings.length !== 1) {
    return ineligible(
      "Simple edit requires exactly one booking on this account.",
    );
  }
  const currentBooking = currentBookings[0];

  const counterBooking = bookings.find(
    (booking) => booking.account !== args.currentAccountId,
  );
  if (!counterBooking?.account) {
    return ineligible("Simple edit requires a distinct counter account.");
  }

  if (
    !preservesSecurityMetadata(currentBooking, counterBooking, args.accounts)
  ) {
    return ineligible("Simple edit would change security booking details.");
  }

  const currentValue = signedBookingAmount(currentBooking);
  const counterValue = signedBookingAmount(counterBooking);
  if (!currentValue || !counterValue) {
    return ineligible("Simple edit requires one positive amount per booking.");
  }
  const amount = toMoney(currentValue).abs();
  if (!amount.equals(toMoney(counterValue).abs())) {
    return ineligible(
      "Simple edit requires matching amounts on both bookings.",
    );
  }
  if (currentValue.startsWith("-") === counterValue.startsWith("-")) {
    return ineligible("Simple edit requires one debit and one credit booking.");
  }

  return {
    eligible: true,
    disabledReason: null,
    initialValues: {
      date: createDateInputValueFromUtcDay(firstDate) ?? firstDate,
      description: args.transaction.description ?? "",
      counterAccountId: counterBooking.account,
      amount: amount.toFixed(),
      direction: currentBooking.debit ? "DEBIT" : "CREDIT",
    },
  };
}

export { getSimpleTransactionUnitIdentifier };
