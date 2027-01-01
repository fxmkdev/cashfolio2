import { describe, expect, it } from "vitest";
import {
  buildNetWorthReconciliationModel,
  getBaselineSource,
} from "./-net-worth-reconciliation";

describe("buildNetWorthReconciliationModel", () => {
  it("does not warn when values match at cent precision", () => {
    const result = buildNetWorthReconciliationModel({
      baselineNetWorth: 100,
      baselineSource: "previous-period",
      currentNetWorth: 130.004,
      totalReturn: 30,
    });

    expect(result).toMatchObject({
      hasMismatch: false,
      expectedNetWorth: 130,
      currentNetWorth: 130,
      difference: 0,
    });
  });

  it("warns when values differ after cent rounding", () => {
    const result = buildNetWorthReconciliationModel({
      baselineNetWorth: 100,
      baselineSource: "previous-period",
      currentNetWorth: 130.01,
      totalReturn: 30,
    });

    expect(result).toMatchObject({
      hasMismatch: true,
      expectedNetWorth: 130,
      currentNetWorth: 130.01,
      difference: 0.01,
    });
  });
});

describe("getBaselineSource", () => {
  it.each([
    ["2024-01-01", "2023-07-15", "previous-period"],
    ["2024-01-01", "2024-01-01", "opening-balance"],
    ["2026-03-15", "2026-03-15", "opening-balance"],
    ["2026-01-01", "2026-01-08", "opening-balance"],
    ["2026-03-01", "2026-01-08", "previous-period"],
  ])(
    "labels the balance before %s for a book opened %s",
    (from, bookStart, expected) => {
      expect(getBaselineSource(from, bookStart)).toBe(expected);
    },
  );
});
