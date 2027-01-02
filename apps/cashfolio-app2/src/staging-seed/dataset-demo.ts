import Decimal from "decimal.js";
import { addUtcDays } from "../shared/date";
import { toUtcPlainDate } from "../shared/temporal-adapters";
import { closeArchivedAccounts } from "./dataset-archived";
import {
  householdMonths,
  portfolioMonth,
  recentExamples,
  tradingMonth,
  type HouseholdMonth,
} from "./dataset-schedule";
import { opening, post, transfer, type SeedBook } from "./dataset-model";

// Year zero starts in July. Year 13 ends on the Zurich seed date.
// Salary, rent and travel plans change independently as the household moves,
// changes jobs, takes a break from flying and eventually sells its car.
const years = [
  // pay, rent, health premium, holiday month, flights, hotels
  ["4800", "1150", "265", 9, "210", "460"],
  ["4950", "1150", "270", 5, "320", "700"],
  ["5050", "1150", "284", 7, "0", "380"],
  ["5300", "1210", "289", 9, "680", "1360"],
  ["5650", "1690", "310", 8, "0", "450"],
  ["5900", "1690", "318", 6, "730", "1150"],
  ["6200", "1690", "326", 9, "390", "840"],
  ["6200", "1690", "330", 0, "0", "0"],
  ["6350", "1740", "344", 8, "0", "590"],
  ["6850", "1740", "355", 7, "0", "1250"],
  ["7100", "1740", "370", 5, "890", "1410"],
  ["7450", "2170", "390", 9, "290", "720"],
  ["7700", "2170", "406", 6, "3260", "5840"],
  ["7950", "2210", "425", 7, "610", "1340"],
] as const;

export const completeHouseholdYears = years.length - 2;

function monthlyPayments(target: SeedBook, { month, on }: HouseholdMonth) {
  const { year, month: m } = month;
  const age = year - toUtcPlainDate(target.startDate).year;
  // Each purchase has a stable calendar slot. Adding a purchase elsewhere
  // or advancing the seed day doesn't reshuffle the other amounts.
  const slot = year * 12 + m;
  const vary = (base: string, step: string, count: number, stride: number) =>
    new Decimal(base).plus(new Decimal(step).times((slot * stride) % count));
  function spend(
    day: number,
    key: string,
    description: string,
    amount: Decimal.Value,
  ) {
    on(day, (date) =>
      transfer(target, date, description, "current", key, amount),
    );
  }
  function receive(
    day: number,
    key: string,
    description: string,
    amount: string,
  ) {
    on(day, (date) =>
      transfer(target, date, description, key, "current", amount),
    );
  }
  return { target, year, age, m, slot, on, vary, spend, receive };
}

type Payments = ReturnType<typeof monthlyPayments>;

function recurringCosts({ age, m, vary, spend, receive }: Payments) {
  const [pay, rent, premium] = years[age]!;
  // Five months between employers, covered by the emergency fund.
  const betweenJobs = age === 9 && m >= 2 && m <= 6;
  if (!betweenJobs) receive(25, "salary", "Monthly salary", pay);
  if (age >= 4 && age !== 9 && m === 11)
    receive(
      22,
      "side-income",
      "Freelance design project",
      age < 8 ? "850" : "1950",
    );
  if (m === 12)
    receive(28, "interest", "Savings interest", age < 7 ? "45.20" : "158.40");

  spend(
    1,
    "rent",
    age < 4 ? "Shared flat rent" : "Apartment rent Zurich",
    rent,
  );
  spend(3, "insurance", "Health insurance premium", premium);
  spend(4, "electricity", "Electricity bill", vary("39", "3.25", 11, 7));
  spend(5, "internet", "Home internet", age < 4 ? "29" : "54");
  if (m <= 4 || m >= 10)
    spend(
      7,
      "heating",
      "District heating",
      vary(m <= 2 || m === 12 ? "140" : "75", "6", 9, 5),
    );
  if (m % 3 === 0)
    spend(
      8,
      "tax",
      "Quarterly tax instalment",
      new Decimal(pay).times(age === 9 ? "0.24" : "0.36").round(),
    );
  spend(23, "fees", "Bank service charge", "5");
  if (!betweenJobs)
    spend(27, "pension", "Pillar 3a contribution", age < 6 ? "150" : "300");
}

function transport({ age, m, vary, spend }: Payments) {
  const ownsCar = age >= 6 && age < 10;
  if (ownsCar) {
    spend(
      9,
      "closed-fuel",
      "Petrol station",
      vary(age === 7 ? "32" : "106", "7.5", 11, 3),
    );
    if (m === 1)
      spend(14, "closed-car-insurance", "Annual vehicle insurance", "1090");
    spend(12, "closed-car-loan", "Car loan instalment", "250");
  } else {
    spend(6, "transport", "ZVV monthly travelcard", age < 6 ? "78" : "99");
  }
  if (m === 4 && !ownsCar)
    spend(15, "cycling", "Spring bike service", vary("85", "15", 7, 3));
}

function groceries({ year, slot, on, target, spend, vary }: Payments) {
  // Groceries include one card purchase split across two categories.
  // Use a calendar price index, independent of the rolling book start.
  const basket = new Decimal("103")
    .plus(new Decimal(year - 2013).times("3.5"))
    .clamp("65", "190");
  for (const week of [0, 1, 2, 3]) {
    const day = 2 + week * 7 + ((slot + week) % 4);
    spend(
      day,
      "groceries",
      week % 2 === 0 ? "Coop groceries" : "Local produce market",
      basket.plus(vary("0", "2.35", 23, week + 3)),
    );
  }
  const food = vary("80", "4.15", 13, 3);
  const supplies = vary("18", "3.5", 11, 5);
  const total = food.plus(supplies);
  on(16, (date) =>
    post(target, date, "Migros groceries and household supplies", [
      { accountKey: "card", value: total.negated() },
      {
        accountKey: "groceries",
        value: food,
        description: "Food and fresh produce",
      },
      {
        accountKey: "household",
        value: supplies,
        description: "Cleaning supplies",
      },
    ]),
  );
  spend(28, "card", "Credit card statement payment", total);
}

function leisureAndPersonal({ age, year, m, slot, spend, vary }: Payments) {
  const [, , , trip, flights, hotels] = years[age]!;
  // The break from eating out and concerts in 2020 stays on the calendar.
  if (year !== 2020) {
    spend(
      10 + (slot % 5),
      "restaurants",
      "Dinner with friends",
      vary("58", "8.45", 19, 5),
    );
    if (m % 2 === 0) spend(21, "restaurants", "Brunch", vary("32", "5", 7, 4));
    for (let i = 0; i < 2 + (slot % 4); i++)
      spend(
        2 + i * 5 + (slot % 3),
        "coffee",
        "Morning coffee at the station",
        year < 2019 ? "4.2" : "4.9",
      );
  }

  if (m === trip) {
    if (flights !== "0") spend(2, "flights", "Return flights", flights);
    spend(17, "travel", "Holiday accommodation", hotels);
  }
  if (m === 2 || m === 9)
    spend(11, "clothing", "Seasonal clothing", vary("115", "21", 13, 5));
  if (m === 12) spend(19, "gifts", "Christmas gifts", vary("290", "45", 11, 3));
  if (m === 5)
    spend(20, "dental", "Annual dental visit", age === 9 ? "3850" : "185");
  if (slot % 7 === 2)
    spend(13, "medical", "Medical consultation", vary("93", "38", 9, 2));
  if (year >= 2018)
    spend(
      19,
      "streaming",
      "Streaming subscription",
      year < 2024 ? "12.90" : "19.90",
    );
  if (age >= 8 && m === 3)
    spend(13, "sports", "Climbing gym membership", "760");
  if (slot % 5 === 0 && year !== 2020)
    spend(18, "tickets", "Concert tickets", vary("64", "18", 11, 2));
}

function householdEvents({ age, m, spend, receive, on, target }: Payments) {
  // One-off events are tied to the same years as the rent, job and car changes.
  if (age === 4 && m === 1)
    spend(9, "furniture", "Furnishing the first apartment", "6200");
  if (age === 5 && m === 8)
    spend(14, "repairs", "Washing machine repair", "580");
  if (age === 8 && m === 4)
    spend(18, "electronics", "Home office computer", "1890");
  if (age === 8 && m === 12)
    spend(22, "laptop-deposit", "Deposit for a loaner laptop", "1890");
  if (age === 9 && m === 1)
    receive(6, "laptop-deposit", "Deposit refunded on laptop return", "1890");
  if (age === 11 && m === 1) {
    receive(1, "loan", "Personal loan disbursement", "15000");
    spend(4, "moving", "Movers and end-of-lease cleaning", "3250");
    spend(9, "furniture", "Furnishing the new apartment", "9200");
  }
  if (age === 6 && m === 1) {
    receive(2, "closed-car-loan", "Car loan disbursement", "12000");
    spend(3, "closed-car", "Used car purchase", "16800");
  }
  // Four annual charges reduce the car's carrying value to its sale price.
  if (age >= 6 && age < 10 && m === 12)
    on(31, (date) =>
      transfer(
        target,
        date,
        "Annual car depreciation",
        "closed-car",
        "car-depreciation",
        "2575",
      ),
    );
  if (age === 10 && m === 1)
    receive(3, "closed-car", "Car sold after switching to rail", "6500");
  if (age === 3 && m === 5)
    receive(19, "closed-project", "Completed consulting project", "1200");
  if (age === 6 && m === 11)
    spend(1, "closed-membership", "Final sports club membership", "180");
  if (age >= 11) spend(12, "loan", "Personal loan repayment", "250");
}

function livingCosts(target: SeedBook, today: Date) {
  for (const schedule of householdMonths(target.startDate, today)) {
    const payments = monthlyPayments(target, schedule);
    recurringCosts(payments);
    transport(payments);
    groceries(payments);
    leisureAndPersonal(payments);
    householdEvents(payments);
  }
}

// Fund each holding inside the market data window. Even an archived foreign
// opening balance would require a price at the start of the household book.
function investments(target: SeedBook, first: Date, today: Date) {
  transfer(
    target,
    first,
    "Managed portfolio: initial funding",
    "savings",
    "managed-portfolio",
    "50000",
  );
  for (const [key, cost, amount] of [
    ["closed-postfinance-eur", "570", "600"],
    ["closed-ubs-usd", "360", "400"],
    ["eur", "1710", "1800"],
    ["usd", "9900", "11000"],
    ["usd-savings", "1125", "1250"],
    ["btc", "6300", "0.18"],
    ["eth", "3750", "2.5"],
  ] as const) {
    post(
      target,
      first,
      `Initial funding: ${target.accounts.find((account) => account.key === key)!.name}`,
      [
        { accountKey: "savings", value: new Decimal(cost).negated() },
        { accountKey: key, value: amount },
      ],
    );
  }
  // Same-day bookings can appear in either order in the ledger. Separate
  // the exchange, initial purchases and subsequent sales by calendar day.
  const purchaseDate = addUtcDays(first, 1);
  for (const [key, cost, quantity] of [
    ["aapl", "3250", "25"],
    ["msft", "2400", "12"],
  ] as const) {
    post(target, purchaseDate, `Initial share purchase: ${key.toUpperCase()}`, [
      { accountKey: "usd", value: new Decimal(cost).negated() },
      { accountKey: key, value: quantity },
    ]);
  }
  closeArchivedAccounts(target, first);
  for (const schedule of householdMonths(first, today)) {
    portfolioMonth(target, today, schedule, first);
  }
  for (const schedule of householdMonths(addUtcDays(purchaseDate, 1), today)) {
    tradingMonth(target, schedule);
  }
  recentExamples(target, today);
}

// Move accumulated pay to savings. Draw it back during a career break or
// large purchase. These are internal transfers and never add income.
function manageCash(target: SeedBook) {
  const changes = new Map<number, { net: Decimal; debits: Decimal }>();
  for (const { bookings } of target.transactions) {
    for (const { accountKey, date, value } of bookings) {
      if (accountKey !== "current") continue;
      const day = date.getTime();
      const change = changes.get(day) ?? {
        net: new Decimal(0),
        debits: new Decimal(0),
      };
      change.net = change.net.plus(value);
      if (new Decimal(value).isNegative())
        change.debits = change.debits.plus(value);
      changes.set(day, change);
    }
  }
  let balance = new Decimal(0);
  for (const [day, { net, debits }] of [...changes].sort(([a], [b]) => a - b)) {
    // Reserve all outgoing payments before counting any of today's receipts.
    const available = balance.plus(debits);
    balance = balance.plus(net);
    if (available.gt(16000)) {
      const contribution = available.minus(12000);
      transfer(
        target,
        new Date(day),
        "Emergency fund contribution",
        "current",
        "savings",
        contribution,
      );
      balance = balance.minus(contribution);
    } else if (debits.isNegative() && available.lt(3000)) {
      const draw = new Decimal(8000).minus(available);
      transfer(
        target,
        addUtcDays(new Date(day), -1),
        "Draw from emergency fund",
        "savings",
        "current",
        draw,
      );
      balance = balance.plus(draw);
    }
  }
}

export function demoTransactions(
  target: SeedBook,
  investmentStart: Date,
  today: Date,
) {
  opening(target, "current", "12000");
  opening(target, "savings", "15000");
  opening(target, "wallet", "350");
  opening(target, "archived", "500");
  opening(target, "closed-ubs-chf", "1200");
  livingCosts(target, today);
  investments(target, investmentStart, today);
  manageCash(target);
}
