import { createGroupPathSegmentsResolver } from "../accounts/hierarchy/groups.server";
import {
  projectAccountList,
  queryAccountGroups,
  queryExistingNodes,
} from "../accounts/queries/selectors.server";
import type {
  loadLedgerPageSnapshot,
  requireLedgerAccount,
} from "./page-snapshot.server";

import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";
import { toMoney, type Money } from "../../shared/money";
import { toNumericMoney } from "../money-boundary";
import { mapWithConcurrencyLimit } from "../concurrency.server";
import { convertBookingValueToReference } from "../period/period-conversion.server";
import {
  deriveLedgerPresentationData,
  type LedgerDerivedAccount,
} from "../ledger-derivation";
import type { readLedgerBookings } from "./page-snapshot.server";

const LEDGER_REFERENCE_CONVERSION_CONCURRENCY = 12;
type LedgerBookings = Awaited<ReturnType<typeof readLedgerBookings>>;
type LedgerBookingRecord = LedgerBookings["bookings"][number];

function convertValues({ bookings, referenceCurrency }: LedgerBookings) {
  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  return mapWithConcurrencyLimit(
    bookings,
    LEDGER_REFERENCE_CONVERSION_CONCURRENCY,
    (booking) =>
      booking.unit
        ? convertBookingValueToReference({
            value: toMoney(booking.value),
            unit: booking.unit,
            currency: booking.currency,
            cryptocurrency: booking.cryptocurrency,
            symbol: booking.symbol,
            tradeCurrency: booking.tradeCurrency,
            date: booking.date,
            referenceCurrency,
            exchangeRateByKey,
          })
        : Promise.resolve<Money | null>(null),
  );
}

const mapLedgerBooking = (
  accountId: string,
  booking: LedgerBookingRecord,
  valueInReferenceCurrency: Money | null,
) => ({
  id: booking.id,
  date: booking.date,
  description: booking.description,
  value: toMoney(booking.value),
  valueInReferenceCurrency,
  unit: booking.unit,
  currency: booking.currency,
  cryptocurrency: booking.cryptocurrency,
  symbol: booking.symbol,
  tradeCurrency: booking.tradeCurrency,
  transactionId: booking.transactionId,
  transactionDescription: booking.transaction.description,
  counterpartyAccounts: [
    ...new Map(
      booking.transaction.bookings
        .filter((sb) => sb.account.id !== accountId)
        .map((sb) => [
          sb.account.id,
          { id: sb.account.id, name: sb.account.name },
        ]),
    ).values(),
  ],
  isOpeningBalancesTransaction: booking.transaction.bookings.some(
    (sb) =>
      sb.account.type === AccountType.EQUITY &&
      sb.account.equityAccountSubtype === EquityAccountSubtype.OPENING_BALANCES,
  ),
});

export async function presentLedger(
  data: LedgerBookings,
  account: LedgerDerivedAccount & { id: string },
  includeReferenceValues: boolean,
) {
  const {
    bookings,
    referenceCurrency,
    periodRange,
    carryOverMetadata,
    firstBooking,
  } = data;
  const convertedValuesInReferenceCurrency =
    includeReferenceValues && referenceCurrency
      ? await convertValues(data)
      : null;
  const mappedBookings = bookings.map((booking, index) =>
    mapLedgerBooking(
      account.id,
      booking,
      convertedValuesInReferenceCurrency?.[index] ?? null,
    ),
  );

  const { rows } = deriveLedgerPresentationData({
    account,
    bookings: mappedBookings,
    hasPeriodFilter: periodRange !== null,
    balanceBeforePeriodRaw: carryOverMetadata.balanceBeforePeriod,
    hasBookingsBeforePeriod: carryOverMetadata.hasBookingsBeforePeriod,
  });

  return {
    referenceCurrency,
    rows,
    firstBookingDate: firstBooking?.date.toISOString() ?? null,
    balanceBeforePeriod: toNumericMoney(carryOverMetadata.balanceBeforePeriod),
    hasBookingsBeforePeriod: carryOverMetadata.hasBookingsBeforePeriod,
  };
}

export function ledgerHeader(
  {
    groupId,
    sortOrder: _sortOrder,
    ...account
  }: Awaited<ReturnType<typeof requireLedgerAccount>>,
  groups: Parameters<typeof createGroupPathSegmentsResolver>[0],
) {
  return {
    ...account,
    groupPathSegments: groupId
      ? createGroupPathSegmentsResolver(groups)(groupId)
      : [],
  };
}

export async function presentLedgerPage(
  accountBookId: string,
  snapshot: Awaited<ReturnType<typeof loadLedgerPageSnapshot>>,
) {
  const { account, metadata, ledger, includeReferenceValues, ...page } =
    snapshot;
  const state = account.isActive ? "active" : "inactive";
  const [rows, accountGroups, existingNodes] = await Promise.all([
    presentLedger(ledger, account, includeReferenceValues),
    queryAccountGroups(accountBookId, state, metadata),
    queryExistingNodes(accountBookId, state, metadata),
  ]);
  const navigationGroups =
    account.type === AccountType.BALANCE
      ? metadata.accountGroups
          .filter((group) => group.type === AccountType.BALANCE)
          .map(({ id, name, parentGroupId, isActive, sortOrder }) => ({
            id,
            name,
            parentGroupId,
            isActive,
            sortOrder,
          }))
      : [];
  return {
    ...page,
    ...rows,
    account: ledgerHeader(account, metadata.accountGroups),
    accounts: projectAccountList(metadata),
    accountGroups,
    existingNodes,
    navigationGroups,
  };
}
