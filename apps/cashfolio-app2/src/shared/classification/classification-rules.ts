import type { NameTranslations } from "@/shared/name-translations";
import type { DisplayLanguage } from "@/i18n";
import { RESOURCE_LIMITS } from "../resources/resource-limits";
import { classIssue, type ClassNameConflict } from "./classification-errors";
import {
  classNameFor,
  defaultsForLanguage,
  nameKey,
} from "./asset-class-names";
import type { ClassificationNode } from "./asset-class";
import { validateAccountGroupName } from "../accounts/account-validation";

type ClassNameInput = {
  id?: string;
  name: string;
  nameTranslations?: NameTranslations;
  parentId: string | null;
  usesDefaultName?: boolean;
};

export function validateClassificationChange(
  nodes: readonly ClassificationNode[],
  data: ClassNameInput,
  languages: readonly DisplayLanguage[] = ["en"],
  previousNodes: readonly ClassificationNode[] = nodes,
) {
  const current = data.id
    ? previousNodes.find((n) => n.id === data.id)
    : undefined;
  if (data.id && !current) throw classIssue("assetClassMissing");
  if (data.parentId && !nodes.some((n) => n.id === data.parentId))
    throw classIssue("assetClassParentMissing");
  let parentId = data.parentId;
  const seen = new Set<string>();
  while (parentId) {
    if (parentId === data.id || seen.has(parentId))
      throw classIssue("assetClassCycle");
    seen.add(parentId);
    parentId = nodes.find((n) => n.id === parentId)?.parentId ?? null;
  }
  const name = data.name.trim();
  if (!name) throw classIssue("assetClassNameRequired");
  if (name.length > RESOURCE_LIMITS.name)
    throw classIssue("assetClassNameTooLong");
  const conflict = classNameConflict(
    nodes,
    { ...data, name },
    languages,
    current,
  );
  if (conflict) throw conflict;
}

export function classNameConflict(
  nodes: readonly ClassificationNode[],
  data: ClassNameInput,
  languages: readonly DisplayLanguage[],
  current?: ClassificationNode,
): ClassNameConflict | undefined {
  const { name } = data;
  const siblings = nodes.filter(
    (n) => n.parentId === data.parentId && n.id !== data.id,
  );
  for (const language of languages) {
    const defaults = defaultsForLanguage(language);
    const candidate = classNameFor(data, defaults, language);
    // Existing collisions must not prevent an unrelated edit or reorder.
    if (
      current?.parentId === data.parentId &&
      nameKey(classNameFor(current, defaults, language)) === nameKey(candidate)
    )
      continue;
    const sibling = siblings.find(
      (n) =>
        nameKey(classNameFor(n, defaults, language)) === nameKey(candidate),
    );
    if (!sibling) continue;
    const builtIn = sibling.usesDefaultName
      ? sibling
      : data.usesDefaultName
        ? data
        : undefined;
    return {
      code: "assetClassNameConflict",
      name: builtIn
        ? classNameFor(builtIn, defaults, language)
        : classNameFor(sibling, defaults, language),
      language,
      ...(builtIn?.id ? { defaultId: builtIn.id } : {}),
    };
  }
  // The database also reserves the original stored spelling.
  if (
    validateAccountGroupName(
      name,
      siblings.map((n) => n.name),
    )
  ) {
    return {
      code: "assetClassNameConflict",
      name,
      language: "en",
    };
  }
}
