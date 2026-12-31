import { AccountType, EquityAccountSubtype } from "../.prisma-client/enums";
import { addAccount, addGroup, type SeedBook } from "./dataset-model";

export function demoExpenseCategories(target: SeedBook) {
  const expense = { equityAccountSubtype: EquityAccountSubtype.EXPENSE };
  for (const [key, name, parentKey] of [
    ["housing", "Housing"],
    ["utilities", "Utilities", "housing"],
    ["daily", "Daily Living"],
    ["health", "Health"],
    ["transportation", "Transportation"],
    ["leisure", "Leisure"],
    ["trips", "Travel", "leisure"],
    ["personal", "Personal"],
  ] as const) {
    addGroup(target, key, name, AccountType.EQUITY, { ...expense, parentKey });
  }

  for (const [key, name, groupKey] of [
    ["rent", "Rent", "housing"],
    ["electricity", "Electricity", "utilities"],
    ["heating", "Heating", "utilities"],
    ["internet", "Internet", "utilities"],
    ["furniture", "Furniture", "housing"],
    ["moving", "Moving Costs", "housing"],
    ["repairs", "Appliance Repairs", "housing"],
    ["groceries", "Groceries", "daily"],
    ["household", "Household Supplies", "daily"],
    ["restaurants", "Restaurants", "daily"],
    ["coffee", "Cafes", "daily"],
    ["insurance", "Health Insurance", "health"],
    ["medical", "Medical Treatments", "health"],
    ["dental", "Dental Care", "health"],
    ["transport", "Public Transport", "transportation"],
    ["cycling", "Cycling", "transportation"],
    ["flights", "Flights", "trips"],
    ["travel", "Hotels", "trips"],
    ["sports", "Sports", "leisure"],
    ["tickets", "Concerts", "leisure"],
    ["streaming", "Streaming", "leisure"],
    ["clothing", "Clothing", "personal"],
    ["electronics", "Electronics", "personal"],
    ["gifts", "Gifts", "personal"],
    ["tax", "Taxes"],
    ["fees", "Bank and Trading Fees"],
  ] as const) {
    addAccount(target, key, name, AccountType.EQUITY, { ...expense, groupKey });
  }
}
