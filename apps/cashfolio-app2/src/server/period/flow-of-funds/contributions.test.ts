import { describe, it, expect } from "vitest";
import { toMoney } from "../../../shared/money";
import type { FundDirection } from "../../../shared/reporting/flow-of-funds";
import { detailCollector } from "./contributions";

describe("Directional transaction details", () => {
  for (const scope of ["all", "cash"] as const) {
    it(
      "selects signed legs before combining a split transaction for " + scope,
      () => {
        function amounts(direction?: FundDirection) {
          const { collect, page } = detailCollector({
            direction,
            scope,
            kind: "source",
            accountId: "rent",
            period: "2026-02",
            accountBookId: "book",
            revision: "rev",
            page: 0,
          });
          for (const value of [-1500, 100, -300])
            collect({
              scope,
              kind: "source",
              accountId: "rent",
              transactionId: "split",
              amount: toMoney(value),
              date: new Date("2026-02-16"),
            });
          return page().rows.map((row) => row.amount);
        }
        expect(amounts("outflows")).toEqual([-1800]);
        expect(amounts("inflows")).toEqual([100]);
        expect(amounts()).toEqual([-1700]);
      },
    );
  }
});
