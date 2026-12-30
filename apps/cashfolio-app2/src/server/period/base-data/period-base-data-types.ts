import type { EquityBooking } from "../../accounts/equity/bookings.server";
import type {
  HoldingRateConvertibleAccount,
  HoldingTransactionInput,
} from "../../holdings/types";
import type { ClassificationNode } from "../../../shared/classification/asset-class";
import { type Money } from "../../../shared/money";
import type {
  AccountTrackingMethod,
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../../../.prisma-client/enums";
import type { NormalizedPeriodSelection } from "../period-selection";
import type { TransferClearingUnitBucket } from "../transfer-clearing/period-transfer-clearing.server";

type PeriodBaseSelectionData = NormalizedPeriodSelection & {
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

type PeriodBaseAccountGroup = {
  id: string;
  name: string;
  parentGroupId: string | null;
};

type PeriodBaseExplicitCounterpart = {
  transactionId: string;
  accountId: string;
  accountName: string;
};

type PeriodBaseRawBalance = {
  accountId: string;
  rawBalance: Money;
  bookingCount?: number;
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
  holdingAccountsResolved: HoldingRateConvertibleAccount[];
  endOfPeriodRawBalances: PeriodBaseRawBalance[];
  transferClearingUnitBuckets: TransferClearingUnitBucket[];
  equityBookings: EquityBooking[];
  explicitCounterparts: PeriodBaseExplicitCounterpart[];
  initialHoldingBalances: PeriodBaseInitialHoldingBalance[];
  holdingTransactions: HoldingTransactionInput[];
  executionResidualTransactions: PeriodBaseExecutionResidualTransaction[];
  cashFlowTransactions: PeriodBaseCashFlowTransaction[];
  hasCashAccounts: boolean;
};
