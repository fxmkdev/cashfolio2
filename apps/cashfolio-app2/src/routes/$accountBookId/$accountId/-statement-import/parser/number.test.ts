import { expect, test } from "vitest";
import { normalizeNumberValue } from "./number";

function parse(value: string, thousandsSeparator: "." | " " = ".") {
  return normalizeNumberValue({
    value,
    field: "amount",
    numberFormat: { decimalSeparator: ",", thousandsSeparator },
    sourceRowNumber: 2,
    required: true,
  });
}

test.each(["42.35", "0.001", "-0.001", "1.000,1.23", "12.34.567", "1e-12"])(
  "reports a CSV number issue before removing invalid grouping in %s",
  (value) => {
    expect(parse(value).errors).toEqual([
      { code: "number", row: 2, field: "amount" },
    ]);
  },
);
test("preserves signed CSV amounts and accepts nonbreaking space grouping", () => {
  const expected = { value: "-1234.50", errors: [] };
  expect(parse("-1.234,50")).toEqual(expected);
  expect(parse("-1\u00a0234,50", " ")).toEqual(expected);
});
