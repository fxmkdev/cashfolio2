import { it, expect } from "vitest";
import { categoryModel } from "./category-series";
import { historyBatch } from "./card.story-fixtures";
import type { ConversionIssue } from "@/shared/reporting/period-display";

function child(id: string, amount: string, issue?: ConversionIssue) {
  return {
    option: {
      kind: "account" as const,
      value: `account:${id}` as const,
      label: id,
    },
    amount,
    issue,
  };
}
const first = {
  ...historyBatch.points[0],
  children: [
    child("a", "100"),
    child("b", "90"),
    child("c", "80"),
    child("d", "70"),
    child("e", "60"),
    child("f", "0", "unavailable"),
  ],
};
const second = {
  ...historyBatch.points[1],
  children: [
    child("e", "100"),
    child("d", "0.004"),
    child("c", "0.004"),
    child("f", "0", "unavailable"),
  ],
};

it("ranks the full window once and retains colors when the leaders change", () => {
  const initial = categoryModel([first]);
  const wide = categoryModel([first, second], initial.series);
  expect(wide.series.map((s) => [s.option?.label, s.slot])).toEqual([
    ["e", 3],
    ["a", 0],
    ["b", 1],
    ["c", 2],
    [undefined, 4],
  ]);
  expect(wide.rows.get(first.periodValue)?.remaining).toEqual({
    amount: 70,
    issue: "partial",
  });
  expect(wide.rows.get(second.periodValue)?.child1).toEqual({
    amount: 0,
    issue: undefined,
  });
  expect(wide.series.at(-1)?.members.map((o) => o.label)).toEqual(["d", "f"]);
  expect(wide.rows.get(second.periodValue)?.["account:f"].issue).toBe(
    "unavailable",
  );
});
it("sums Other before rounding, distinguishes missing prices and ranks ties by id", () => {
  const others = {
    ...second,
    children: [child("z", "0.004"), child("f", "0.004", "partial")],
  };
  const model = categoryModel([first, others]);
  expect(model.rows.get(second.periodValue)?.remaining).toEqual({
    amount: 0.01,
    issue: "partial",
  });
  expect(model.series.at(-1)?.members.map((o) => o.label)).toEqual([
    "e",
    "f",
    "z",
  ]);
  expect(
    categoryModel([second]).rows.get(second.periodValue)?.child3.issue,
  ).toBe("unavailable");
  expect(categoryModel([]).series).toEqual([]);
});
