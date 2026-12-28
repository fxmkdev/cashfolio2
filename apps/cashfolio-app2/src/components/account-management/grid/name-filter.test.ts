import { expect, it } from "vitest";
import { matchesAccountName } from "./name-filter";

it.each([
  ["equals", "cash", true],
  ["equals", "efectivo", true],
  ["equals", "efec", false],
  ["startsWith", "ca", true],
  ["startsWith", "efec", true],
  ["endsWith", "ash", true],
  ["endsWith", "tivo", true],
  ["contains", "fect", true],
  ["notContains", "ash", false],
  ["notContains", "fect", false],
  ["notContains", "bank", true],
  ["notEqual", "cash", false],
  ["notEqual", "efectivo", false],
  ["notEqual", "bank", true],
] as const)(
  "matches %s %s against each account name",
  (filterOption, filterText, expected) => {
    expect(
      matchesAccountName({
        data: { searchNames: ["Cash", "Efectivo"] },
        value: "efectivo",
        filterOption,
        filterText,
      }),
    ).toBe(expected);
  },
);

it("keeps filtering rows without translations by their visible name", () => {
  expect(
    matchesAccountName({
      value: "cash",
      filterOption: "equals",
      filterText: "cash",
    }),
  ).toBe(true);
});
