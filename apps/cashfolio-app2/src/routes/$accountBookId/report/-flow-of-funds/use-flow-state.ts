import { useSessionStorage } from "@mantine/hooks";
import type { FundScope } from "@/shared/reporting/flow-of-funds";
type State = {
  scope: FundScope;
  allocation: boolean;
  table: boolean;
  valuations: boolean;
  paths: Record<string, string[]>;
};
const defaults: State = {
  scope: "all",
  allocation: false,
  table: false,
  valuations: true,
  paths: {},
};
function deserialize(raw?: string): State {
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
