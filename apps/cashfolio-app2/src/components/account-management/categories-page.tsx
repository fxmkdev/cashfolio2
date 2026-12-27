import { useTranslation } from "react-i18next";
import { useCanEditBook } from "@/components/book-role";
import { useState } from "react";
import { Alert, Button } from "@mantine/core";
import { PageShell } from "@/components/layout/page-shell";
import { HierarchyOrganizer } from "@/components/hierarchy-organize/organizer";
import { useHierarchyManagement } from "@/components/hierarchy-organize/use-hierarchy-management";
import { AccountsPageHeader } from "./header";
import { AccountsPageDialogs } from "./dialogs/dialogs";
import type { AccountsPageViewProps } from "./view-types";
import { useExpandedGroups } from "@/hooks/use-expanded-groups";

type CategoryOrganizer = ReturnType<typeof useHierarchyManagement>;
type CategoryTreeProps = {
  props: AccountsPageViewProps;
  organizer: CategoryOrganizer;
  editorOpened: boolean;
  expansion: ReturnType<typeof useExpandedGroups>;
  setInteractionBlocked: (blocked: boolean) => void;
};
function CategoryTree({
  props,
  organizer,
  editorOpened,
  expansion,
  setInteractionBlocked,
}: CategoryTreeProps) {
  const { t } = useTranslation("common");
  return (
    <HierarchyOrganizer
      accountBookId={props.accountBookId}
      organizer={organizer}
      management={{
        addChildLabel:
          props.tab === "EQUITY-INCOME" ? t("income") : t("expense"),
        editorOpened,
        expansion,
        showArchived: props.showArchived ?? false,
        onInteractionBlockedChange: setInteractionBlocked,
        onEdit: (node) => props.onEditHierarchyNode?.(node),
        onAddChild: (node) => props.onAddHierarchyChild?.(node, "account"),
        onAddGroup: (node) => props.onAddHierarchyChild?.(node, "accountGroup"),
        onOpenLeaf: props.onOpenLedger,
      }}
    />
  );
}
function CategoryDialogs({
  props,
  organizer,
}: Pick<CategoryTreeProps, "props" | "organizer">) {
  return (
    <AccountsPageDialogs
      {...props}
      onRefreshConstraints={organizer.refresh}
      editorSubmitState={{
        ...organizer.submitState,
        isSubmitting: organizer.pending,
      }}
      onSubmitCreateAccount={(values) =>
        organizer.performEdit(() => props.onSubmitCreateAccount(values))
      }
      onSubmitCreateGroup={(values) =>
        organizer.performEdit(() => props.onSubmitCreateGroup(values))
      }
      onSubmitUpdateAccount={(values) =>
        organizer.performEdit(
          () => props.onSubmitUpdateAccount(values),
          props.editingAccount
            ? { id: props.editingAccount.id, nodeType: "account" }
            : undefined,
        )
      }
      onSubmitUpdateGroup={(values) =>
        organizer.performEdit(
          () => props.onSubmitUpdateGroup(values),
          props.editingGroup
            ? { id: props.editingGroup.id, nodeType: "accountGroup" }
            : undefined,
        )
      }
    />
  );
}
export function CategoriesPageView(props: AccountsPageViewProps) {
  const { t } = useTranslation("mutation");
  const organizer = useHierarchyManagement({
    accountBookId: props.accountBookId,
    page: "categories",
    api: props.organizerApi,
    onSaved: props.onOrganizeSaved ?? (() => {}),
    refreshMetadata: props.onRefreshConstraints,
  });
  const [interactionBlocked, setInteractionBlocked] = useState(false);
  const expansion = useExpandedGroups(
    `cashfolio:expandedGroups:${props.accountBookId}:active:${props.tab}`,
    undefined,
    true,
  );
  const editorOpened =
    props.createModalOpened ||
    props.createGroupModalOpened ||
    props.editModalOpen ||
    props.editGroupModalOpen;

  return (
    <PageShell>
      <AccountsPageHeader
        {...props}
        managementPending={
          organizer.blocked || interactionBlocked || editorOpened
        }
      />
      {organizer.loadError && (
        <Alert color="red" role="alert">
          {t("loadHierarchy")}
          <Button variant="subtle" onClick={() => void organizer.load()}>
            {t("retry")}
          </Button>
        </Alert>
      )}
      {organizer.snapshot && (
        <CategoryTree
          props={props}
          organizer={organizer}
          editorOpened={editorOpened}
          expansion={expansion}
          setInteractionBlocked={setInteractionBlocked}
        />
      )}
      {useCanEditBook() && (
        <CategoryDialogs props={props} organizer={organizer} />
      )}
    </PageShell>
  );
}
