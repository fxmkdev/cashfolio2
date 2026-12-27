import type { ClassificationNode } from "../../../shared/classification/asset-class";
import { type Money } from "../../../shared/money";
import type {
  AccountTrackingMethod,
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import type { PeriodSpecifier } from "../period-selection";
import type { TransferClearingUnitBucket } from "../transfer-clearing/period-transfer-clearing.server";

type PeriodBaseSelectionData = {
  periodValue: string;
  label: string;
  periodSpecifier: PeriodSpecifier;
  granularity: "month" | "year";
  year: number;
  month: number | null;
  from: Date;
  to: Date;
  queryEndExclusive: Date;
  initialHoldingDate: Date;
  isBeforeAccountBookStart: boolean;
  minPeriodDate: Date;
};

export type PeriodBaseAssetLiabilityAccount = {
  trackingMethod?: AccountTrackingMethod;
  assetClassId: string | null;

  id: string;
  name: string;
  groupId: string | null;
  type: AccountType;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  isCashAccount: boolean;
};

type PeriodBaseHoldingAccount = {
  id: string;
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
};

type PeriodBaseAccountGroup = {
  id: string;
  name: string;
  parentGroupId: string | null;
};

export type PeriodBaseEquityBooking = {
  description?: string | null;
  transactionDescription?: string | null;
  id: string;
  accountId: string;
  accountName: string;
  accountGroupId: string | null;
  equityAccountSubtype: EquityAccountSubtype;
  transactionId: string;
  date: Date;
  value: Money;
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
};

type PeriodBaseExplicitCounterpart = {
  transactionId: string;
  accountId: string;
  accountName: string;
};

type PeriodBaseRawBalance = {
  accountId: string;
  rawBalance: Money;
};

type PeriodBaseHoldingBooking = {
  id: string;
  description?: string | null;
  transactionDescription?: string | null;
  transactionId?: string | null;
  accountId: string;
  date: Date;
  value: Money;
  unit: Unit;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  accountType: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
};

export type PeriodBaseHoldingTransaction = {
  id: string;
  bookings: PeriodBaseHoldingBooking[];
};

export type PeriodBaseCashFlowTransaction = {
  description?: string | null;
  id: string;
  bookings: Array<{
    id: string;
    date: Date;
    value: Money;
    unit: Unit;
    currency: string | null;
    cryptocurrency: string | null;
    symbol: string | null;
    tradeCurrency: string | null;
    account: {
      id: string;
      name: string;
      groupId: string | null;
      type: AccountType;
      isCashAccount: boolean;
      equityAccountSubtype?: EquityAccountSubtype | null;
    };
  }>;
};

export type PeriodBaseExecutionResidualTransaction = {
  id: string;
  bookings: Array<{
    id: string;
    accountId: string;
    date: Date;
    value: Money;
    unit: Unit;
    currency: string | null;
    cryptocurrency: string | null;
    symbol: string | null;
    tradeCurrency: string | null;
    account: { name: string };
  }>;
};

type PeriodBaseInitialHoldingBalance = {
  accountId: string;
  rawBalance: Money;
};

export type PeriodBaseData = {
  flowOpening?: {
    revision: string;
    balances: PeriodBaseRawBalance[];
    clearing: TransferClearingUnitBucket[];
  };
  assetClasses?: ClassificationNode[];
  accountBookId: string;
  periodValue: string;
  referenceCurrency: string;
  selection: PeriodBaseSelectionData;
  allAccountGroups: PeriodBaseAccountGroup[];
  baseAssetLiabilityAccounts: PeriodBaseAssetLiabilityAccount[];
  holdingAccountsResolved: PeriodBaseHoldingAccount[];
  endOfPeriodRawBalances: PeriodBaseRawBalance[];
  transferClearingUnitBuckets: TransferClearingUnitBucket[];
  equityBookings: PeriodBaseEquityBooking[];
  explicitCounterparts: PeriodBaseExplicitCounterpart[];
  initialHoldingBalances: PeriodBaseInitialHoldingBalance[];
  holdingTransactions: PeriodBaseHoldingTransaction[];
  executionResidualTransactions: PeriodBaseExecutionResidualTransaction[];
  cashFlowTransactions: PeriodBaseCashFlowTransaction[];
  hasCashAccounts: boolean;
};
