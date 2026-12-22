import { AsyncLocalStorage } from "node:async_hooks";
import type { ValuationRateSource } from "./valuation/types";

type Timing = { count: number; ms: number };
type Diagnostics = {
  operations: Record<string, Timing>;
  sources: Partial<Record<ValuationRateSource, number>>;
};

const storage = new AsyncLocalStorage<Diagnostics>();

export function historyDiagnosticsEnabled() {
  return (
    process.env.HISTORY_PERF_LOG === "1" ||
    (typeof __E2E_BUILD__ !== "undefined" &&
      __E2E_BUILD__ &&
      process.env.HISTORY_BENCHMARK === "1")
  );
}

export function withHistoryDiagnostics<T>(
  run: (diagnostics?: Diagnostics) => Promise<T>,
) {
  if (!historyDiagnosticsEnabled()) return run();
  const diagnostics: Diagnostics = { operations: {}, sources: {} };
  return storage.run(diagnostics, () => run(diagnostics));
}

// Fixed operation names only. Never include query arguments, IDs or amounts.
export function recordHistoryTiming(name: string, start: number) {
  const diagnostics = storage.getStore();
  if (!diagnostics) return;
  const timing = (diagnostics.operations[name] ??= { count: 0, ms: 0 });
  timing.count++;
  timing.ms += performance.now() - start;
}

export async function timeHistoryOperation<T>(
  name: string,
  run: () => Promise<T>,
) {
  if (!storage.getStore()) return run();
  const start = performance.now();
  try {
    return await run();
  } finally {
    recordHistoryTiming(name, start);
  }
}

export function recordHistorySource(source: ValuationRateSource) {
  const diagnostics = storage.getStore();
  if (diagnostics)
    diagnostics.sources[source] = (diagnostics.sources[source] ?? 0) + 1;
}
