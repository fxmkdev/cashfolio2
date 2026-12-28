import { type AccountInput, type AccountGroupInput } from "../accounts-types";

export type { AccountBookMutationResult as AccountMutationOperationResult } from "../../run-account-book-mutation.server";

export type AccountUpdateInput = AccountInput & {
  id: string;
};

export type AccountGroupUpdateInput = AccountGroupInput & {
  id: string;
};

export type AccountBookNodeIdInput = {
  id: string;
  accountBookId: string;
};
