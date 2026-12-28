import {
  withNameTranslations,
  readNameTranslations,
} from "../shared/name-translations";
import { createServerFn } from "@tanstack/react-start";
import { enabledLanguages } from "../users/language.server";
import { createId } from "@paralleldrive/cuid2";
import type { Prisma } from "../.prisma-client/client";
import { prisma } from "../prisma.server";
import { ensureAuthorizedForAccountBookId } from "../account-books/functions.server";
import { ASSET_CLASS_SCHEME_ID } from "../shared/classification/asset-class";
import { classIssue } from "../shared/classification/classification-errors";
import { resolveClassChange } from "../shared/classification/class-change";
import { validateClassificationChange } from "../shared/classification/classification-rules";
import {
  assertRecord,
  requireEnumField,
  requireStringField,
  optionalField,
  nullableOptionalField,
} from "./input-validation";
import { ensureAuthorizedAccountBookMutation } from "./mutation-guard.server";
import { withAccountBookMutation } from "./account-book-mutation.server";
import { withDatabaseConflictRetry } from "./database-conflict-retry.server";
import { invalidatePeriodBaseDataCacheForAccountBook } from "./period/cache/period-base-data-cache.server";
import {
  assetClassNodeSelection,
  readClassDeleteRevision,
  readManagedAssetClasses,
  writeAssetClass,
} from "./classification-data.server";

function bookInput(value: unknown) {
  assertRecord(value);
  return { accountBookId: requireStringField(value, "accountBookId") };
}
function nullableId(value: Record<string, unknown>, field: string) {
  return value[field] === null ? null : requireStringField(value, field);
}
/** Shared editor metadata; assignment counts are only needed by Settings. */
export const getAssetClassNodes = createServerFn({ method: "GET" })
  .validator(bookInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return (
      await prisma.classificationNode.findMany({
        where: {
          accountBookId: data.accountBookId,
          schemeId: ASSET_CLASS_SCHEME_ID,
        },
        select: { ...assetClassNodeSelection, nameTranslations: true },
      })
    ).map(withNameTranslations);
  });

export const getAssetClasses = createServerFn({ method: "GET" })
  .validator(bookInput)
  .handler(async ({ data }) => {
    await ensureAuthorizedForAccountBookId(data.accountBookId);
    return readManagedAssetClasses(prisma, data.accountBookId);
  });
async function mutate(
  accountBookId: string,
  operation: (tx: Prisma.TransactionClient) => Promise<void>,
) {
  await ensureAuthorizedAccountBookMutation(accountBookId);
  await withDatabaseConflictRetry(() =>
    withAccountBookMutation(accountBookId, operation),
  );
  await invalidatePeriodBaseDataCacheForAccountBook(accountBookId);
}

function saveInput(value: unknown) {
  assertRecord(value);
  const book = bookInput(value);
  const nameAction = optionalField(value, "nameAction", (data, field) =>
    requireEnumField(data, field, ["keep", "rename", "restore"] as const),
  );
  if (nameAction === "restore")
    return {
      parentId: nullableOptionalField(value, "parentId", requireStringField),
      ...book,
      id: requireStringField(value, "id"),
      nameAction,
    } as const;
  const parentId = nullableId(value, "parentId");
  if (nameAction === "keep")
    return {
      ...book,
      id: requireStringField(value, "id"),
      nameAction,
      parentId,
    } as const;
  return {
    ...book,
    id: optionalField(value, "id", requireStringField),
    nameAction,
    name: requireStringField(value, "name").trim(),
    nameTranslations:
      value.nameTranslations === undefined
        ? undefined
        : readNameTranslations(value.nameTranslations),
    parentId,
  };
}

export const saveAssetClass = createServerFn({ method: "POST" })
  .validator(saveInput)
  .handler(async ({ data }) =>
    mutate(data.accountBookId, async (tx) => {
      const where = {
        accountBookId: data.accountBookId,
        schemeId: ASSET_CLASS_SCHEME_ID,
      };
      const nodes = (await tx.classificationNode.findMany({ where })).map(
        withNameTranslations,
      );
      const current = nodes.find((n) => n.id === data.id);
      const change = resolveClassChange(current, data);
      validateClassificationChange(
        nodes,
        { id: data.id, ...change },
        enabledLanguages(),
      );
      const sortOrder =
        current?.parentId === change.parentId
          ? current.sortOrder
          : Math.max(
              -1,
              ...nodes
                .filter((n) => n.parentId === change.parentId)
                .map((n) => n.sortOrder),
            ) + 1;
      if (data.id)
        await tx.classificationNode.update({
          where: { id_schemeId_accountBookId: { ...where, id: data.id } },
          data: { ...change, sortOrder },
        });
      else
        await tx.classificationNode.create({
          data: {
            ...where,
            id: createId(),
            ...change,
            sortOrder,
          },
        });
    }),
  );
export const deleteAssetClass = createServerFn({ method: "POST" })
  .validator((value: unknown) => {
    assertRecord(value);
    return {
      ...bookInput(value),
      id: requireStringField(value, "id"),
      replacementId: nullableId(value, "replacementId"),
      deleteRevision: requireStringField(value, "deleteRevision"),
    };
  })
  .handler(async ({ data }) =>
    mutate(data.accountBookId, async (tx) => {
      const where = {
        accountBookId: data.accountBookId,
        schemeId: ASSET_CLASS_SCHEME_ID,
      };
      if (
        data.deleteRevision !==
        (await readClassDeleteRevision(tx, data.accountBookId))
      )
        throw classIssue("assetClassDeleteStale");
      const node = await tx.classificationNode.findUnique({
        where: { id_schemeId_accountBookId: { ...where, id: data.id } },
        include: {
          children: { select: { id: true } },
          assignments: { select: { accountId: true } },
        },
      });
      if (!node) throw classIssue("assetClassMissing");
      if (node.children.length) throw classIssue("assetClassHasChildren");
      if (data.replacementId === data.id)
        throw classIssue("assetClassReplacement");
      await writeAssetClass(
        tx,
        data.accountBookId,
        node.assignments.map((a) => a.accountId),
        data.replacementId,
      );
      await tx.classificationNode.delete({
        where: { id_schemeId_accountBookId: { ...where, id: data.id } },
      });
    }),
  );
