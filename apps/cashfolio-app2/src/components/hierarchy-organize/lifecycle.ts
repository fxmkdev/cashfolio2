import { organizeDisplayRows } from "@/shared/hierarchy-organize/tree";
import {
  BulkLifecycleConflict,
  planBulkLifecycle,
} from "@/shared/hierarchy-organize/lifecycle";
import { accountConstraint } from "@/components/account-tree/account-constraint";
import type { TFunction } from "i18next";
import type {
  OrganizeLifecycleAction,
  OrganizeNodeRef,
  OrganizeNode,
  OrganizeSnapshot,
} from "@/shared/hierarchy-organize/types";

export function organizeLifecycleAvailability(
  snapshot: OrganizeSnapshot | undefined,
  target: OrganizeNodeRef,
  action: OrganizeLifecycleAction,
) {
  const node = snapshot?.nodes.find(
    (item) => item.id === target.id && item.nodeType === target.nodeType,
  );
  const availability = node && snapshot?.actionAvailability[target.id];
  const enabled =
    action === "archive"
      ? availability?.archivable
      : action === "unarchive"
        ? availability?.unarchivable
        : availability?.deletable;
  const reason =
    action === "archive"
      ? availability?.archiveDisabledReason
      : action === "unarchive"
        ? availability?.unarchiveDisabledReason
        : availability?.deleteDisabledReason;
  return {
    enabled: !!enabled,
    reason:
      reason ??
      "This item is no longer available for that action. Refresh and try again.",
  };
}

export function bulkLifecycleAvailability(
  snapshot: OrganizeSnapshot | undefined,
  targets: OrganizeNodeRef[],
  action: OrganizeLifecycleAction,
) {
  try {
    planBulkLifecycle(snapshot, targets, action);
    return { enabled: true, error: undefined };
  } catch (error) {
    return {
      enabled: false,
      error:
        error instanceof Error
          ? error
          : new Error("Refresh the hierarchy before saving."),
    };
  }
}

export function bulkDisabledReason(
  error: Error | undefined,
  t: TFunction<"mutation">,
) {
  if (!error) return undefined;
  if (!(error instanceof BulkLifecycleConflict))
    return t("organize:itemMissing");
  const reason = lifecycleReason(error.reason, t);
  return error.blocker
    ? t("organize:blockedBy", {
        item: error.item,
        reason,
        blocker: error.blocker,
      })
    : t("organize:blocked", { item: error.item, reason });
}

function lifecycleReason(reason: string, t: TFunction<"mutation">) {
  switch (reason) {
    case "Account is already archived":
    case "Group is already archived":
      return t("organize:alreadyArchived");
    case "Account is already active":
    case "Group is already active":
      return t("organize:alreadyActive");
    default:
      return accountConstraint(reason, t) ?? t("organize:itemMissing");
  }
}

export function bulkStatusAction(
  snapshot: OrganizeSnapshot | undefined,
  targets: OrganizeNodeRef[],
): "archive" | "unarchive" {
  return targets.length > 0 &&
    targets.every((target) =>
      snapshot?.nodes.some(
        (node) =>
          node.id === target.id &&
          node.nodeType === target.nodeType &&
          node.isActive === false,
      ),
    )
    ? "unarchive"
    : "archive";
}

/** Reflect a confirmed commit while its canonical version/eligibility reloads. */
export function committedLifecycleView(
  before: OrganizeSnapshot,
  action: OrganizeLifecycleAction,
  node: OrganizeNode,
) {
  const siblings = organizeDisplayRows(before.nodes, true).filter(
    (item) => (item.parentId ?? null) === node.parentId,
  );
  const index = siblings.findIndex((item) => item.id === node.id);
  const focusFallbackIds: string[] = [];
  for (let distance = 1; distance < siblings.length; distance++) {
    const after = siblings[index + distance];
    const previous = siblings[index - distance];
    if (after) focusFallbackIds.push(after.id);
    if (previous) focusFallbackIds.push(previous.id);
  }
  return {
    snapshot: {
      ...before,
      nodes:
        action === "delete"
          ? before.nodes.filter((item) => item.id !== node.id)
          : before.nodes.map((item) =>
              item.id === node.id && item.nodeType !== "assetClass"
                ? { ...item, isActive: action === "unarchive" }
                : item,
            ),
    },
    revealIds: [node.id, ...(node.parentId ? [node.parentId] : [])],
    focusFallbackIds,
  };
}

export function committedBulkLifecycleView(
  before: OrganizeSnapshot,
  action: OrganizeLifecycleAction,
  targets: OrganizeNodeRef[],
) {
  let snapshot = before;
  const revealIds: string[] = [];
  const focusFallbackIds: string[] = [];
  for (const target of targets) {
    const node = snapshot.nodes.find((node) => node.id === target.id)!;
    const view = committedLifecycleView(snapshot, action, node);
    snapshot = view.snapshot;
    revealIds.push(...view.revealIds);
    focusFallbackIds.push(...view.focusFallbackIds);
  }
  return {
    snapshot,
    revealIds: [...new Set(revealIds)],
    focusFallbackIds: [...new Set(focusFallbackIds)],
  };
}
