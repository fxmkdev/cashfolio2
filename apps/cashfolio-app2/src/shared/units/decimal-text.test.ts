import { expect, test } from "vitest";
import { normalizeUnsignedDecimalText } from "./decimal-text";

const german = { decimalSeparator: ",", thousandSeparator: "." };
test.each([
  "42.35",
  "1e-12",
  "-42,35",
  "+42",
  "1,2.34",
  "12.34.567",
  "1,,5",
  "1.234,",
  "EUR 2",
  "",
])("rejects malformed or signed pasted amounts (%s)", (value) => {
  expect(normalizeUnsignedDecimalText(value, german)).toBeNull();
});
test("keeps every digit of grouped and ungrouped decimal amounts", () => {
  const fraction = "0".repeat(29) + "1";
  for (const integer of ["1.234.567", "1234567"]) {
    expect(normalizeUnsignedDecimalText(integer + "," + fraction, german)).toBe(
      "1234567." + fraction,
    );
  }
  expect(
    normalizeUnsignedDecimalText("12,34,567.89", {
      decimalSeparator: ".",
      thousandSeparator: ",",
      thousandsGroupStyle: "lakh",
    }),
  ).toBe("1234567.89");
});
