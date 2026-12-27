import { useSessionStorage } from "@mantine/hooks";
import type { FundScope } from "@/shared/reporting/flow-of-funds";
import type { ValuationMode } from "./chart-model";

type State = {
  scope: FundScope;
  allocation: boolean;
  table: boolean;
  valuations: boolean;
  valuationMode: ValuationMode;
  paths: Record<string, string[]>;
};
const defaults: State = {
  scope: "all",
  allocation: false,
  table: false,
  valuations: true,
  valuationMode: "net",
  paths: {},
};
export function deserialize(raw?: string): State {
  try {
    const parsed = JSON.parse(raw ?? "null") as Partial<State> | null;
    if (!parsed) return defaults;
    const paths = Object.fromEntries(
      Object.entries(parsed.paths ?? {}).filter(
        ([, p]) => Array.isArray(p) && p.every((v) => typeof v === "string"),
      ),
    );
    return {
      scope: parsed.scope === "cash" ? "cash" : "all",
      allocation: parsed.allocation === true,
      table: parsed.table === true,
      valuations: parsed.valuations !== false,
      // The old switch controlled both charts. Keep an explicit opt-out.
      valuationMode:
        parsed.valuationMode === "gross" ||
        parsed.valuationMode === "exclude" ||
        parsed.valuationMode === "net"
          ? parsed.valuationMode
          : parsed.valuations === false
            ? "exclude"
            : "net",
      paths,
    };
  } catch {
    return defaults;
  }
}

export function useFlowState(accountBookId: string) {
  const key = "cashfolio:flowOfFunds:" + accountBookId;
  const [state, setState] = useSessionStorage<State>({
    key,
    defaultValue: defaults,
    deserialize,
  });
  const update = (next: Partial<State>) =>
    setState((prev) => ({ ...prev, ...next }));
  return { state, update, storagePrefix: key };
}
