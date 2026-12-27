import { ReturnCalculationError } from "./return-calculation-error.server";
import { beforeEach, expect, it, vi } from "vitest";
import { ResourceLimitError } from "../../resource-error";
const solver = vi.hoisted(() => vi.fn());
vi.mock("./return-irr.server", () => ({
  calculateMoneyWeightedReturn: solver,
}));
import { returns } from "./return-test-support";
beforeEach(() => {
  solver.mockReset();
});
it("explains an unavailable return when the solver exceeds its deterministic workload", async () => {
  solver.mockImplementation(() => {
    throw new ReturnCalculationError(
      "complex",
      "Money-weighted return is too complex to resolve uniquely.",
    );
  });
  const { result } = await returns({ initial: { a: "100" } });
  expect(result.mwr).toBeNull();
  expect(result.valuations.length).toBeGreaterThan(0);
  expect(result.diagnostics).toEqual([
    {
      code: "complex",
    },
  ]);
});
it("never exposes an unexpected solver error", async () => {
  solver.mockImplementation(() => {
    throw new Error("internal failure");
  });
  const { result } = await returns({ initial: { a: "100" } });
  expect(result.diagnostics).toEqual([{ code: "returnMissing" }]);
});
it("propagates request cancellation instead of disguising it as a missing metric", async () => {
  const cancelled = new ResourceLimitError("Cancelled", 503, 0, "cancelled");
  solver.mockImplementation(() => {
    throw cancelled;
  });
  await expect(returns({ initial: { a: "100" } })).rejects.toBe(cancelled);
});
