import { defaultAssetClassIds } from "../shared/classification/asset-class";
import {
  archivedHouseholdAccounts,
  archivedHouseholdTransactions,
} from "./dataset-archived";
import Decimal from "decimal.js";
import { AccountType, EquityAccountSubtype } from "../.prisma-client/enums";
import { addUtcDays } from "../shared/date";
import {
  AAPL,
  BTC,
  CHF,
  ETH,
  EUR,
  MSFT,
  USD,
  addAccount,
  addGroup,
  opening,
  post,
  statementImportCsvFormat,
  transfer,
  type SeedBook,
} from "./dataset-model";
import { demoExpenseCategories } from "./dataset-expenses";

import {
  householdMonths,
  portfolioMonth,
  recentExamples,
  tradingMonth,
  type HouseholdMonth,
} from "./dataset-schedule";

export function householdAccounts(
  target: SeedBook,
  profile: "benchmark" | "demo" = "benchmark",
) {
  addGroup(target, "cash", "Cash", AccountType.BALANCE, {
    isCashAccount: true,
  });
  for (const [key, name] of [
    ["zkb", "Zürcher Kantonalbank"],
    ["postfinance", "PostFinance"],
    ["swissquote", "Swissquote"],
  ]) {
    addGroup(target, key, name, AccountType.BALANCE, {
      parentKey: "cash",
      isCashAccount: true,
    });
  }
  addGroup(target, "investments", "Investments", AccountType.BALANCE);
  addGroup(target, "securities", "Shares", AccountType.BALANCE, {
    parentKey: "investments",
  });
  addGroup(target, "crypto", "Cryptocurrencies", AccountType.BALANCE, {
    parentKey: "investments",
  });
  cashAccounts(target);
  investmentsAndDebt(target);
  categories(target, profile);
  archivedHouseholdAccounts(target, profile);
}

function cashAccounts(target: SeedBook) {
  for (const [key, name, groupKey, unit] of [
    ["current", "Everyday account CHF", "zkb", CHF],
    ["savings", "Emergency savings CHF", "zkb", CHF],
    ["wallet", "Cash wallet CHF", "cash", CHF],
    ["eur", "Travel account EUR", "postfinance", EUR],
    ["usd", "Broker cash USD", "swissquote", USD],
    ["usd-savings", "USD Savings Account", "zkb", USD],
    ["spare", "Holiday savings CHF", "postfinance", CHF],
  ] as const) {
    addAccount(target, key, name, AccountType.BALANCE, {
      ...unit,
      groupKey,
      isCashAccount: true,
      assetClassId:
        key === "wallet"
          ? defaultAssetClassIds.PHYSICAL_CASH
          : defaultAssetClassIds.BANK_DEPOSITS,
      ...(key === "current" ? { statementImportCsvFormat } : undefined),
    });
  }
}

function investmentsAndDebt(target: SeedBook) {
  for (const [key, name, groupKey, unit, assetClassId] of [
    [
      "aapl",
      "Apple shares",
      "securities",
      AAPL,
      defaultAssetClassIds.LISTED_EQUITIES,
    ],
    [
      "msft",
      "Microsoft shares",
      "securities",
      MSFT,
      defaultAssetClassIds.LISTED_EQUITIES,
    ],
    [
      "btc",
      "Bitcoin wallet",
      "crypto",
      BTC,
      defaultAssetClassIds.CRYPTOCURRENCIES,
    ],
    [
      "btc-transfer-source",
      "Bitcoin transfer source",
      "crypto",
      BTC,
      defaultAssetClassIds.CRYPTOCURRENCIES,
    ],
    [
      "btc-transfer-destination",
      "Bitcoin transfer destination",
      "crypto",
      BTC,
      defaultAssetClassIds.CRYPTOCURRENCIES,
    ],
    [
      "eth",
      "Ethereum wallet",
      "crypto",
      ETH,
      defaultAssetClassIds.CRYPTOCURRENCIES,
    ],
    [
      "pension",
      "Pillar 3a savings",
      "investments",
      CHF,
      defaultAssetClassIds.BANK_DEPOSITS,
    ],
  ] as const) {
    addAccount(target, key, name, AccountType.BALANCE, {
      ...unit,
      groupKey,
      assetClassId,
    });
  }
  addAccount(
    target,
    "managed-portfolio",
    "Managed Portfolio CHF",
    AccountType.BALANCE,
    {
      ...CHF,
      groupKey: "investments",
      assetClassId: defaultAssetClassIds.MULTI_ASSET_INVESTMENTS,
      trackingMethod: "TOTAL_PORTFOLIO_VALUE",
    },
  );
  for (const [key, name] of [
    ["card", "Credit card CHF"],
    ["loan", "Personal loan CHF"],
  ]) {
    addAccount(target, key, name, AccountType.BALANCE, {
      ...CHF,
    });
  }
}

function categories(target: SeedBook, profile: "demo" | "benchmark") {
  if (profile === "benchmark") {
    for (const [key, name] of [
      ["housing", "Housing"],
      ["daily", "Daily living"],
      ["leisure", "Leisure and travel"],
    ]) {
      addGroup(target, key, name, AccountType.EQUITY, {
        equityAccountSubtype: EquityAccountSubtype.EXPENSE,
      });
    }
  }
  for (const [key, name] of [
    ["salary", "Salary"],
    ["interest", "Interest and dividends"],
    ["side-income", "Freelance income"],
  ]) {
    addAccount(target, key, name, AccountType.EQUITY, {
      equityAccountSubtype: EquityAccountSubtype.INCOME,
    });
  }
  if (profile === "demo") {
    demoExpenseCategories(target);
  } else {
    for (const [key, name, groupKey] of [
      ["rent", "Rent", "housing"],
      ["utilities", "Utilities and internet", "housing"],
      ["insurance", "Health insurance", "daily"],
      ["groceries", "Groceries", "daily"],
      ["household", "Household supplies", "daily"],
      ["transport", "Public transport", "daily"],
      ["tax", "Taxes", undefined],
      ["restaurants", "Cafes and restaurants", "leisure"],
      ["travel", "Travel", "leisure"],
      ["fees", "Bank and trading fees", undefined],
    ] as const) {
      addAccount(target, key, name, AccountType.EQUITY, {
        groupKey,
        equityAccountSubtype: EquityAccountSubtype.EXPENSE,
      });
    }
  }
  addAccount(
    target,
    "btc-transfer-fees",
    "Bitcoin transfer fees",
    AccountType.EQUITY,
    {
      equityAccountSubtype: EquityAccountSubtype.EXPENSE,
    },
  );
  addAccount(target, "opening", "Opening Balances", AccountType.EQUITY, {
    equityAccountSubtype: EquityAccountSubtype.OPENING_BALANCES,
  });
}

/** Fixed workload for the History, multi-year read and return regression fixtures. */
export function householdTransactions(target: SeedBook, today: Date) {
  for (const [key, value] of [
    ["current", "12000"],
    ["savings", "35000"],
    ["wallet", "350"],
    ["eur", "1800"],
    ["usd", "5000"],
    ["usd-savings", "1250"],
    ["pension", "24000"],
    ["managed-portfolio", "50000"],
    ["aapl", "25"],
    ["msft", "12"],
    ["btc", "0.18"],
    ["eth", "2.5"],
    ["loan", "-15000"],
  ] as const) {
    opening(target, key, value);
  }
  archivedHouseholdTransactions(target);

  dailyBenchmarkPurchases(target, today);
  for (const schedule of householdMonths(target.startDate, today)) {
    benchmarkMonth(target, today, schedule);
  }
  recentExamples(target, today);
}

function dailyBenchmarkPurchases(target: SeedBook, today: Date) {
  for (
    let date = target.startDate, index = 0;
    date <= today;
    date = addUtcDays(date, 1), index++
  ) {
    const amount = new Decimal("4.2").plus(
      new Decimal(index % 7).times("0.35"),
    );
    transfer(
      target,
      date,
      "Morning coffee at the station",
      "current",
      "restaurants",
      amount,
    );
    if (index % 3 === 0) {
      transfer(
        target,
        date,
        "Coop groceries",
        "current",
        "groceries",
        new Decimal("48.5").plus(new Decimal(index % 19).times("2.15")),
      );
    }
    if (index % 14 === 0) {
      post(target, date, "Migros groceries and household supplies", [
        { accountKey: "card", value: "-110.8" },
        {
          accountKey: "groceries",
          value: "84.3",
          description: "Food and fresh produce",
        },
        {
          accountKey: "household",
          value: "26.5",
          description: "Cleaning supplies",
        },
      ]);
    }
  }
}

function benchmarkMonth(
  target: SeedBook,
  today: Date,
  schedule: HouseholdMonth,
) {
  const { month, on } = schedule;
  function pay(day: number, description: string, to: string, value: string) {
    on(day, (date) =>
      transfer(target, date, description, "current", to, value),
    );
  }
  on(25, (date) =>
    transfer(target, date, "Monthly salary", "salary", "current", "6800"),
  );

  pay(1, "Apartment rent Zurich", "rent", "2100");
  pay(3, "Health insurance premium", "insurance", "380");
  pay(5, "Electricity and internet", "utilities", "179");
  portfolioMonth(target, today, schedule);
  pay(6, "ZVV monthly travelcard", "transport", "89");
  pay(8, "Tax savings instalment", "tax", "450");
  pay(12, "Personal loan repayment", "loan", "250");
  pay(26, "Emergency fund contribution", "savings", "1000");
  pay(27, "Pillar 3a contribution", "pension", "250");
  on(28, (date) => settleCard(target, date));
  tradingMonth(target, schedule);
  if (month.month === 7) summerHoliday(target, schedule);
  if (month.month === 12) {
    on(20, (date) =>
      transfer(
        target,
        date,
        "Annual freelance project",
        "side-income",
        "current",
        "1200",
      ),
    );
    on(31, (date) =>
      transfer(
        target,
        date,
        "Savings interest",
        "interest",
        "savings",
        "145.25",
      ),
    );
  }
}

function settleCard(target: SeedBook, date: Date) {
  const cardBalance = Decimal.sum(
    0,
    ...target.transactions.flatMap((transaction) =>
      transaction.bookings
        .filter(
          (booking) => booking.accountKey === "card" && booking.date <= date,
        )
        .map((booking) => booking.value),
    ),
  );
  transfer(
    target,
    date,
    "Credit card statement payment",
    "current",
    "card",
    cardBalance.negated(),
  );
}

function summerHoliday(target: SeedBook, { on }: HouseholdMonth) {
  on(10, (date) =>
    post(target, date, "Summer holiday hotel in Italy", [
      { accountKey: "eur", value: "-680" },
      { accountKey: "travel", value: "680", metadata: EUR },
    ]),
  );
  on(9, (date) =>
    post(target, date, "Travel money exchange CHF to EUR", [
      { accountKey: "current", value: "-760" },
      { accountKey: "eur", value: "800" },
    ]),
  );
}
