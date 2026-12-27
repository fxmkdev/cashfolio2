import { describe, expect, test } from "vitest";
import {
  createSimpleTransactionFormInitialValues,
  toSimpleTransactionSubmitDate,
} from "./simple-transaction-modal";

describe("createSimpleTransactionFormInitialValues", () => {
  test("uses the add-transaction default date when initial values are omitted", () => {
    const today = new Date("2026-05-18T00:00:00.000Z");

    const result = createSimpleTransactionFormInitialValues({
      today,
    });

    expect(result).toEqual({
      date: today,
      description: "",
      counterAccountId: "",
      amount: undefined,
      direction: "DEBIT",
    });
  });

  test("keeps the copied initial date", () => {
    const today = new Date("2026-05-18T00:00:00.000Z");
    const copiedDate = new Date("2026-01-15T00:00:00.000Z");

    const result = createSimpleTransactionFormInitialValues({
      today,
      initialValues: {
        date: copiedDate,
        description: "Copied transaction",
        counterAccountId: "expense-1",
        amount: "12",
        direction: "CREDIT",
      },
    });

    expect(result).toEqual({
      date: copiedDate,
      description: "Copied transaction",
      counterAccountId: "expense-1",
      amount: "12",
      direction: "CREDIT",
    });
  });
});

describe("toSimpleTransactionSubmitDate", () => {
  test("serializes the default DateInput date as a canonical UTC day", () => {
    const today = new Date(2026, 4, 18);

    expect(toSimpleTransactionSubmitDate(today, today)).toBe(
      "2026-05-18T00:00:00.000Z",
    );
  });

  test.each([
    ["04.03.2026", "de-DE", "2026-03-04"],
    ["23/04/2026", "en-GB", "2026-04-23"],
  ])("respects the validated date %s in %s", (value, locale, expected) => {
    expect(
      toSimpleTransactionSubmitDate(value, new Date(2026, 0, 1), locale),
    ).toBe(expected + "T00:00:00.000Z");
  });

  test("uses the fallback date when the submitted date is empty", () => {
    const fallback = new Date(2026, 4, 18);

    expect(toSimpleTransactionSubmitDate(null, fallback)).toBe(
      "2026-05-18T00:00:00.000Z",
    );
  });
});
