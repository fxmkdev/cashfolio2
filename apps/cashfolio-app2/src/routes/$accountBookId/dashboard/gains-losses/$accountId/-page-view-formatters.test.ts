import { englishReportT } from "@/shared/reporting/report-test-support";
import { describe, expect, it } from "vitest";
import {
  formatDescription,
  getLedgerActionTooltipLabel,
  toEventSide,
} from "./-page-view-formatters";
import type { RealizedEventRow } from "./-page-view-types";

function asEventWithQuantity(
  quantity: number,
  source: RealizedEventRow["pricing"]["source"] = "directConversion",
): RealizedEventRow {
  return { quantity, pricing: { source } } as RealizedEventRow;
}

describe("page view formatters", () => {
  it("maps event quantity to side", () => {
    expect(toEventSide(asEventWithQuantity(1))).toBe("buy");
    expect(toEventSide(asEventWithQuantity(-1))).toBe("sell");
    expect(toEventSide(asEventWithQuantity(0))).toBe("flat");
    expect(toEventSide(asEventWithQuantity(1, "transferBasis"))).toBe(
      "transfer",
    );
    expect(toEventSide(asEventWithQuantity(-1, "transferBasis"))).toBe(
      "transfer",
    );
  });

  it("normalizes empty descriptions", () => {
    expect(formatDescription(null)).toBe("—");
    expect(formatDescription("   ")).toBe("—");
    expect(formatDescription("Trade A")).toBe("Trade A");
  });

  it("selects ledger tooltip label from capability and target type", () => {
    expect(
      getLedgerActionTooltipLabel(
        {
          canOpenLedger: true,
          isVirtualTarget: false,
        },
        englishReportT,
      ),
    ).toBe("Open in Ledger");
    expect(
      getLedgerActionTooltipLabel(
        {
          canOpenLedger: false,
          isVirtualTarget: true,
        },
        englishReportT,
      ),
    ).toBe("Virtual accounts have no ledger");
    expect(
      getLedgerActionTooltipLabel(
        {
          canOpenLedger: false,
          isVirtualTarget: false,
        },
        englishReportT,
      ),
    ).toBe("No ledger transaction");
  });
});
