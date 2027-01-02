import { defaultAssetClassIds } from "../shared/classification/asset-class";
import {
  fromUtcPlainDate,
  toTemporalInstant,
  toUtcPlainDate,
} from "../shared/temporal-adapters";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../.prisma-client/enums";
import { addUtcDays, startOfUtcMonth } from "../shared/date";
import {
  CHF,
  EUR,
  addAccount,
  addGroup,
  book,
  opening,
  post,
  transfer,
  type SeedBook,
  type SeedDataset,
} from "./dataset-model";
import { completeHouseholdYears, demoTransactions } from "./dataset-demo";
import { householdAccounts, householdTransactions } from "./dataset-household";

export { GAIN_LOSS_ACCOUNT_KEY } from "./dataset-model";
export type {
  SeedAccount,
  SeedBook,
  SeedBooking,
  SeedDataset,
  SeedGroup,
  SeedTransaction,
} from "./dataset-model";

/** Interpret the deployment clock in Switzerland; persisted dates use UTC days. */
export function getZurichToday(now = new Date()): Date {
  return fromUtcPlainDate(
    toTemporalInstant(now).toZonedDateTimeISO("Europe/Zurich").toPlainDate(),
  );
}

function resolveToday(today: Date | undefined): Date {
  if (!today) return getZurichToday();
  if (
    !Number.isFinite(today.getTime()) ||
    today.toISOString().slice(11) !== "00:00:00.000Z"
  ) {
    throw new Error(
      "Seed today must be a valid calendar date at UTC midnight.",
    );
  }
  return new Date(today);
}

function threeYearsBefore(today: Date): Date {
  return fromUtcPlainDate(toUtcPlainDate(today).subtract({ years: 3 }));
}

function edgeCases(startDate: Date, today: Date): SeedBook {
  const target = book("edge-cases", "2. Valuation Edge Cases", startDate);
  addGroup(target, "cash", "Cash", AccountType.BALANCE, {
    isCashAccount: true,
  });
  addAccount(target, "current", "Transfer account CHF", AccountType.BALANCE, {
    ...CHF,
    groupKey: "cash",
    isCashAccount: true,
    assetClassId: defaultAssetClassIds.BANK_DEPOSITS,
  });
  addAccount(target, "eur", "Transfer account EUR", AccountType.BALANCE, {
    ...EUR,
    groupKey: "cash",
    isCashAccount: true,
    assetClassId: defaultAssetClassIds.BANK_DEPOSITS,
  });
  addAccount(target, "opening", "Opening Balances", AccountType.EQUITY, {
    equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
  });
  addAccount(
    target,
    "unlisted",
    "Unlisted investment (valuation unavailable)",
    AccountType.BALANCE,
    {
      unit: Unit.SECURITY,
      symbol: "CFDEMO_UNLISTED",
      tradeCurrency: "CHF",
      assetClassId: defaultAssetClassIds.ALTERNATIVE_INVESTMENTS,
    },
  );
  addAccount(
    target,
    "travel",
    "Travel in multiple currencies",
    AccountType.EQUITY,
    { equityAccountSubtype: EquityAccountSubtype.EXPENSE },
  );
  opening(target, "current", "1500");
  opening(target, "eur", "500");
  opening(target, "unlisted", "10");
  const monthStart = startOfUtcMonth(today);
  post(
    target,
    addUtcDays(monthStart, -1),
    "Month-end transfer with next-day settlement",
    [
      { accountKey: "current", value: "-190" },
      { accountKey: "eur", value: "200", date: monthStart },
    ],
  );
  post(target, today, "Cross-currency restaurant bill", [
    { accountKey: "eur", value: "-45" },
    { accountKey: "travel", value: "45", metadata: EUR },
  ]);
  return target;
}

export function generateStagingDataset(today?: Date): SeedDataset {
  return generateDataset(resolveToday(today), "demo");
}

/** Keep the fixed regression workload independent of changes to the demo. */
export function generateBenchmarkDataset(today: Date): SeedDataset {
  return generateDataset(resolveToday(today), "benchmark");
}

function generateDataset(
  resolvedToday: Date,
  profile: "demo" | "benchmark",
): SeedDataset {
  const startDate = threeYearsBefore(resolvedToday);
  const openingJuly = toUtcPlainDate(resolvedToday)
    .subtract({ years: completeHouseholdYears + 1 })
    .with({ month: 7, day: 1 });
  const household = book(
    "household",
    "1. Swiss Household Demo",
    profile === "demo" ? fromUtcPlainDate(openingJuly) : startDate,
  );
  householdAccounts(household, profile);
  const edges = edgeCases(startDate, resolvedToday);
  if (profile === "demo") {
    demoTransactions(household, startDate, resolvedToday);
    transfer(
      edges,
      resolvedToday,
      "Rounding demo: shared travel expense",
      "current",
      "travel",
      "394.503",
    );
  } else {
    householdTransactions(household, resolvedToday);
  }
  return {
    today: resolvedToday,
    books: [household, edges, book("empty", "3. Empty Demo", startDate)],
  };
}

/** Upload this sample to Everyday account CHF to exercise statement import. */
export function generateStatementImportSample(today?: Date): string {
  const day = resolveToday(today).toISOString().slice(0, 10);
  return [
    "date,amount,original amount,original currency,exchange rate,description",
    `${day},-54.60,,,,Demo statement groceries`,
    `${day},-42.75,-45.00,EUR,0.95,Demo statement restaurant abroad`,
    `${day},125.00,,,,Demo statement freelance payment`,
    "",
  ].join("\n");
}
