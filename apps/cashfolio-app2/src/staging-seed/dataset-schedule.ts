import Decimal from "decimal.js";
import { Temporal } from "../shared/temporal";
import { fromUtcPlainDate, toUtcPlainDate } from "../shared/temporal-adapters";
import { addUtcDays, earliestDate } from "../shared/date";
import {
  BTC,
  EUR,
  GAIN_LOSS_ACCOUNT_KEY,
  USD,
  post,
  transfer,
  type SeedBook,
} from "./dataset-model";

export type HouseholdMonth = {
  month: Temporal.PlainDate;
  index: number;
  on: (day: number, action: (date: Date) => void) => void;
};

export function* householdMonths(
  first: Date,
  today: Date,
): Generator<HouseholdMonth> {
  const end = toUtcPlainDate(today);
  for (
    let month = toUtcPlainDate(first).with({ day: 1 }), index = 0;
    Temporal.PlainDate.compare(month, end) <= 0;
    month = month.add({ months: 1 }), index++
  ) {
    const on = (day: number, action: (date: Date) => void) => {
      const date = fromUtcPlainDate(month.with({ day }));
      if (date >= first && date <= today) action(date);
    };
    yield { month, index, on };
  }
}

export function portfolioMonth(
  target: SeedBook,
  today: Date,
  { month, index, on }: HouseholdMonth,
  fundedOn?: Date,
) {
  on(5, (date) =>
    transfer(
      target,
      date,
      "Managed portfolio: contribution",
      "current",
      "managed-portfolio",
      "250",
    ),
  );
  if (month.month === 6) {
    on(20, (date) => {
      if (fundedOn && date <= fundedOn) return;
      transfer(
        target,
        date,
        "Managed portfolio: withdrawal",
        "managed-portfolio",
        "current",
        "1000",
      );
    });
  }
  // Statement value changes after cash flows, rather than automatic holding prices.
  const valuationDate = earliestDate([
    today,
    fromUtcPlainDate(month.with({ day: month.daysInMonth })),
  ]);
  const adjustment = ["600", "-350", "450", "250", "-200", "500"][index % 6]!;
  transfer(
    target,
    valuationDate,
    "Managed portfolio: statement valuation",
    GAIN_LOSS_ACCOUNT_KEY,
    "managed-portfolio",
    adjustment,
  );
  on(6, (date) =>
    post(target, date, "USD savings: monthly currency exchange", [
      { accountKey: "current", value: "-90" },
      { accountKey: "usd-savings", value: "100" },
    ]),
  );
}

export function tradingMonth(target: SeedBook, { index, on }: HouseholdMonth) {
  on(15, (date) => {
    const price = new Decimal(130).plus(new Decimal(index).times("2.5"));
    post(target, date, "Apple share purchase", [
      { accountKey: "aapl", value: "2" },
      { accountKey: "usd", value: price.times(2).negated() },
    ]);
    post(target, date, "Broker currency exchange CHF to USD", [
      { accountKey: "current", value: "-540" },
      { accountKey: "usd", value: "600" },
    ]);
    post(target, date, "Bitcoin savings purchase", [
      {
        accountKey: "current",
        value: new Decimal(35000)
          .plus(new Decimal(index).times(1000))
          .times("0.003")
          .negated(),
      },
      { accountKey: "btc", value: "0.003" },
    ]);
  });
  if (index % 3 === 0) {
    on(18, (date) =>
      post(target, date, "Quarterly share dividend", [
        { accountKey: "usd", value: "32.5" },
        { accountKey: "interest", value: "-32.5", metadata: USD },
      ]),
    );
    on(20, (date) =>
      post(target, date, "Partial sale of Apple shares", [
        { accountKey: "aapl", value: "-1" },
        {
          accountKey: "usd",
          value: new Decimal(145).plus(new Decimal(index).times("2.6")),
        },
      ]),
    );
  }
}

export function recentExamples(target: SeedBook, today: Date) {
  post(target, addUtcDays(today, -21), "Bitcoin transfer demo: purchase", [
    { accountKey: "btc-transfer-source", value: "0.01" },
    { accountKey: "current", value: "-1000" },
  ]);
  post(
    target,
    addUtcDays(today, -14),
    "Bitcoin transfer demo: transfer with network fee",
    [
      { accountKey: "btc-transfer-source", value: "-0.01" },
      { accountKey: "btc-transfer-destination", value: "0.0099" },
      { accountKey: "btc-transfer-fees", value: "0.0001", metadata: BTC },
    ],
  );
  post(target, addUtcDays(today, -7), "Bitcoin transfer demo: partial sale", [
    { accountKey: "btc-transfer-destination", value: "-0.004" },
    { accountKey: "current", value: "600" },
  ]);

  transfer(
    target,
    addUtcDays(today, -9),
    "Returned household purchase",
    "household",
    "current",
    "39.9",
  );
  post(target, addUtcDays(today, -7), "Ethereum purchase", [
    { accountKey: "current", value: "-650" },
    { accountKey: "eth", value: "0.2" },
  ]);
  post(target, addUtcDays(today, -2), "Partial Ethereum sale", [
    { accountKey: "eth", value: "-0.1" },
    { accountKey: "current", value: "340" },
  ]);
  post(target, today, "Microsoft partial sale", [
    { accountKey: "msft", value: "-1" },
    { accountKey: "usd", value: "420" },
  ]);
  // Reports stop at yesterday in UTC; allow for Zurich already being a day ahead.
  post(
    target,
    addUtcDays(today, -2),
    "Grouping demo: EUR card purchase settled in CHF",
    [
      { accountKey: "current", value: "-105" },
      { accountKey: "travel", value: "100", metadata: EUR },
    ],
  );
  transfer(target, today, "Cash withdrawal", "current", "wallet", "100");
  transfer(
    target,
    today,
    "Market stall vegetables",
    "wallet",
    "groceries",
    "18.5",
  );
}
