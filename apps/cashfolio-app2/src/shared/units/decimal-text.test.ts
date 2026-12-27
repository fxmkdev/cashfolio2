import { expect, test } from "vitest";
import { normalizeUnsignedDecimalText } from "./decimal-text";

const german = { decimalSeparator: ",", thousandSeparator: "." };
test.each([
  "42.35",
  "00.001",
  "01.234,56",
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

test("distinguishes decimal fractions from groups with a leading zero", () => {
  const english = { decimalSeparator: ".", thousandSeparator: "," };
  expect(normalizeUnsignedDecimalText("0.001", german)).toBeNull();
  expect(normalizeUnsignedDecimalText("0,001", english)).toBeNull();
  expect(normalizeUnsignedDecimalText("0,001", german)).toBe("0.001");
  expect(normalizeUnsignedDecimalText("0.001", english)).toBe("0.001");
  expect(normalizeUnsignedDecimalText("1.234,56", german)).toBe("1234.56");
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
