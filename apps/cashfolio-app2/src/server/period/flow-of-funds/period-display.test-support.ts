import { vi } from "vitest";
import { toMoney } from "../../../shared/money";
import type { FundNode } from "../../../shared/reporting/flow-of-funds";

export async function missingRate(currency: string, missingDate: Date) {
  const rates = await import("../../valuation/rate-lookups.server");
  vi.spyOn(rates, "getCurrencyExchangeRate").mockImplementation(
    async ({ sourceCurrency, date: day }) => {
      if (
        sourceCurrency === currency &&
        day.getTime() === missingDate.getTime()
      )
        return null;
      return toMoney(
        sourceCurrency === "USD"
          ? day.getUTCFullYear() === 2021
            ? "0.8"
            : "0.9"
          : 1,
      );
    },
  );
}

export function nodes(roots: FundNode[]): FundNode[] {
  return roots.flatMap((root) => [root, ...nodes(root.children)]);
}
