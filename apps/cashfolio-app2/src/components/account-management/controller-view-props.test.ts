import { expect, it, vi } from "vitest";
import { getAccountsControllerViewProps } from "./controller-view-props";

it.each([false, true])(
  "gates populated Return feedback, basis controls and drawer props (enabled=%s)",
  (enabled) => {
    const returns = {
      loading: false,
      error: "Return could not be loaded. Please try again.",
      retry: vi.fn(),
      target: { kind: "account" as const, id: "selected-account" },
      onClose: vi.fn(),
    };
    const setBasis = vi.fn();
    const loaderData = {
      accountGroups: [],
      archivedAccountGroups: [],
      archivedExistingNodes: [],
      existingNodes: [],
      unitUsage: {},
    };
    // Supply the state consumed by this pure mapper; unrelated controller
    // request state, grid callbacks and modal actions are outside this test.
    const fixture = {
      options: {
        accountBookId: "book",
        tab: "BALANCE",
        mode: "active",
        grouping: "accountStructure",
        showArchived: false,
      },
      model: {
        accountsListReturnEnabled: enabled,
        returns,
        returnBasis: { basis: "cumulative", setBasis },
        data: { isEquityTab: false, loaderData, gainLoss: {} },
        modalState: {},
        presentation: { rows: [] },
      },
      management: { actions: {} },
      grid: {},
    } as unknown as Parameters<typeof getAccountsControllerViewProps>[0];

    const props = getAccountsControllerViewProps(fixture);

    if (!enabled) {
      expect(props.returns).toBeUndefined();
      expect(props.onReturnBasisChange).toBeUndefined();
      expect(props.returnCalculation).toBeUndefined();
      return;
    }
    expect(props.returns).toBe(returns);
    expect(props.returns?.error).toBe(returns.error);
    expect(props.onReturnBasisChange).toBe(setBasis);
    expect(props.returnBasis).toBe("cumulative");
    expect(props.returnCalculation).toEqual({
      target: returns.target,
      onClose: returns.onClose,
      refreshKey: loaderData,
    });
  },
);
