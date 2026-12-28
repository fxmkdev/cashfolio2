import type { SimpleTransactionInitialValues } from "@/components/transactions/simple-transaction-modal";
import type { SimpleTransactionEditInitialValues } from "./page-data";
import type { LedgerTransactionApi } from "./page-mutation-actions";
import type {
  RebookingState,
  SplitModalInitialValues,
} from "./transaction-dialog.types";

export type LoadedTransaction = Awaited<
  ReturnType<LedgerTransactionApi["getTransaction"]>
>;
type ActiveBase = { id: number; opened: boolean; submitting: boolean };
export type TransactionFlow =
  | { kind: "idle" }
  | { kind: "loading"; id: number }
  | (ActiveBase & {
      kind: "createSimple";
      initialValues?: SimpleTransactionInitialValues;
    })
  | (ActiveBase & {
      kind: "createSplit";
      initialValues?: SplitModalInitialValues;
      source: "NEW" | "COPY" | "DRAFT";
      exitingSimple?: SimpleTransactionInitialValues;
    })
  | (ActiveBase & {
      kind: "editSimple";
      transaction: LoadedTransaction;
      initialValues: SimpleTransactionEditInitialValues;
    })
  | (ActiveBase & { kind: "editSplit"; transaction: LoadedTransaction })
  | (ActiveBase & { kind: "rebook"; rebooking: RebookingState })
  | (ActiveBase & {
      kind: "delete";
      transaction: { id: string; description: string };
    });
export type ActiveTransactionFlow = Exclude<
  TransactionFlow,
  { kind: "idle" | "loading" }
>;
type DialogKind = "createSimple" | "createSplit" | "edit" | "rebook" | "delete";
export type TransactionFlowEvent =
  | { type: "show"; flow: TransactionFlow }
  | { type: "close"; id: number; dialog: DialogKind }
  | { type: "submitting"; id: number; dialog: DialogKind; value: boolean }
  | { type: "exit"; id: number; dialog: DialogKind };

export function transactionWorkflowReducer(
  state: TransactionFlow,
  event: TransactionFlowEvent,
): TransactionFlow {
  if (event.type === "show") return event.flow;
  if (
    state.kind === "idle" ||
    state.id !== event.id ||
    state.kind === "loading"
  )
    return state;
  const matches =
    event.dialog === "edit"
      ? state.kind === "editSimple" || state.kind === "editSplit"
      : event.dialog === state.kind;
  if (event.type === "close") {
    if (!matches) return state;
    // The ledger derives delete visibility directly from its target.
    return state.kind === "delete"
      ? { kind: "idle" }
      : { ...state, opened: false };
  }
  if (event.type === "submitting")
    return matches ? { ...state, submitting: event.value } : state;
  if (event.dialog === "createSimple" && state.kind === "createSplit")
    return { ...state, exitingSimple: undefined };
  return matches && !state.opened ? { kind: "idle" } : state;
}
