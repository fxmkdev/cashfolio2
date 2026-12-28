import { createServerFn } from "@tanstack/react-start";
import { runAccountBookMutation } from "../../run-account-book-mutation.server";
import { readOrganizeSnapshot } from "../organize/data.server";
import { planBulkLifecycle } from "../../../shared/hierarchy-organize/lifecycle";
import { validateAccountTreeBatch } from "../organize/input";
import {
  archiveAccountOperation,
  archiveAccountGroupOperation,
  unarchiveAccountOperation,
  unarchiveAccountGroupOperation,
} from "./status.server";
import {
  deleteAccountOperation,
  deleteAccountGroupOperation,
} from "./delete.server";
import type { OrganizeLifecycleAction } from "../../../shared/accounts/organize/types";

const operations = {
  archive: {
    account: archiveAccountOperation,
    accountGroup: archiveAccountGroupOperation,
  },
  unarchive: {
    account: unarchiveAccountOperation,
    accountGroup: unarchiveAccountGroupOperation,
  },
  delete: {
    account: deleteAccountOperation,
    accountGroup: deleteAccountGroupOperation,
  },
};

async function mutateBatch(
  data: ReturnType<typeof validateAccountTreeBatch>,
  action: OrganizeLifecycleAction,
) {
  return runAccountBookMutation(data.accountBookId, async (tx) => {
    const before = await readOrganizeSnapshot(
      tx,
      data.accountBookId,
      "balance",
    );
    const ordered = planBulkLifecycle(before, data.items, action);
    for (const target of ordered) {
      const operation = operations[action][target.nodeType];
      await operation({ accountBookId: data.accountBookId, id: target.id }, tx);
    }
    return { data: undefined, invalidatePeriodCache: true };
  });
}

export const archiveAccountTreeItems = createServerFn({ method: "POST" })
  .validator(validateAccountTreeBatch)
  .handler(({ data }) => mutateBatch(data, "archive"));

export const deleteAccountTreeItems = createServerFn({ method: "POST" })
  .validator(validateAccountTreeBatch)
  .handler(({ data }) => mutateBatch(data, "delete"));

export const unarchiveAccountTreeItems = createServerFn({ method: "POST" })
  .validator(validateAccountTreeBatch)
  .handler(({ data }) => mutateBatch(data, "unarchive"));
