import type { ClassChange } from "@/shared/classification/class-change";
import { useUserLocale } from "@/user-locale-context";
import { useTranslation } from "react-i18next";
import { useCanEditBook } from "@/components/book-role";
import { Alert, Button, Group, Stack, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import type { ColDef } from "ag-grid-enterprise";
import { useState } from "react";
import { HierarchyOrganizer } from "@/components/hierarchy-organize/organizer";
import { useHierarchyManagement } from "@/components/hierarchy-organize/use-hierarchy-management";
import type { OrganizerApi } from "@/components/hierarchy-organize/use-organizer";
import type { OrganizeDisplayRow } from "@/shared/hierarchy-organize/tree";
import {
  ClassDialog,
  type ManagedClass,
  type ClassDraft,
} from "./-class-dialog";

function useClassColumns(): ColDef<OrganizeDisplayRow>[] {
  const { t } = useTranslation("assetClasses");
  const locale = useUserLocale();
  return [
    {
      colId: "accounts",
      headerName: t("accounts"),
      width: 230,
      minWidth: 210,
      valueGetter: ({ data }) =>
        data?.nodeType === "assetClass"
          ? t("counts", {
              active: data.activeCount.toLocaleString(locale),
              archived: data.archivedCount.toLocaleString(locale),
            })
          : "",
    },
  ];
}
export type ClassificationsPageProps = {
  accountBookId?: string;
  organizerApi?: OrganizerApi;
  nodes: ManagedClass[];
  onSave: (draft: ClassChange) => Promise<void>;
  onDelete: (id: string, replacementId: string | null) => Promise<void>;
  onRefresh: () => Promise<void>;
};
export function ClassificationsPageView(props: ClassificationsPageProps) {
  return <ClassificationsPageContent key={props.accountBookId} {...props} />;
}
function ClassificationsPageContent(props: ClassificationsPageProps) {
  const { t } = useTranslation("assetClasses");
  const columns = useClassColumns();
  const organizer = useHierarchyManagement({
    accountBookId: props.accountBookId ?? "storybook",
    page: "assetClasses",
    api: props.organizerApi,
    onSaved: () => {},
    refreshMetadata: props.onRefresh,
  });
  const [dialog, setDialog] = useState<ClassDraft | null>(null);
  const [interactionBlocked, setInteractionBlocked] = useState(false);
  const nodes =
    organizer.snapshot?.nodes.filter(
      (node) => node.nodeType === "assetClass",
    ) ?? props.nodes;
  return (
    <Stack flex={1} mih={0}>
      {useCanEditBook() && (
        <>
          <Group justify="end">
            <Button
              leftSection={<IconPlus size={16} />}
              disabled={organizer.blocked || interactionBlocked || !!dialog}
              onClick={() => setDialog({ name: "", parentId: null })}
            >
              {t("newTitle")}
            </Button>
          </Group>
          <Text size="sm" c="dimmed">
            {t("description")}
          </Text>
        </>
      )}
      {organizer.loadError && (
        <Alert color="red" role="alert">
          {t("mutation:loadHierarchy")}
          <Button variant="subtle" onClick={() => void organizer.load()}>
            {t("mutation:retry")}
          </Button>
        </Alert>
      )}
      {organizer.snapshot && (
        <HierarchyOrganizer
          accountBookId={props.accountBookId ?? "storybook"}
          organizer={organizer}
          management={{
            editorOpened: !!dialog,
            columns,
            onInteractionBlockedChange: setInteractionBlocked,
            onEdit: (node) =>
              setDialog(nodes.find((n) => n.id === node.id) ?? null),
            onAddChild: (node) => setDialog({ name: "", parentId: node.id }),
          }}
          renderLifecycleDialog={(target, close) =>
            target?.action === "delete" &&
            target.node.nodeType === "assetClass" ? (
              <ClassDialog
                draft={target.node}
                deleting
                nodes={nodes}
                onClose={close}
                onRefresh={organizer.refresh}
                onSave={props.onSave}
                submitState={{
                  ...organizer.submitState,
                  isSubmitting: organizer.pending,
                }}
                onDelete={(id, replacementId) =>
                  organizer.performLifecycle(
                    "delete",
                    { id, nodeType: "assetClass" },
                    close,
                    replacementId,
                  )
                }
              />
            ) : null
          }
        />
      )}
      <Text size="sm" c="dimmed">
        {t("unassigned")}
      </Text>
      {dialog && (
        <ClassDialog
          draft={dialog}
          enabledLanguages={organizer.snapshot?.enabledLanguages}
          nodes={nodes}
          onClose={() => setDialog(null)}
          onRefresh={organizer.refresh}
          onDelete={props.onDelete}
          submitState={{
            ...organizer.submitState,
            isSubmitting: organizer.pending,
          }}
          onSave={(draft) =>
            organizer.performEdit(
              () => props.onSave(draft),
              draft.id ? { id: draft.id, nodeType: "assetClass" } : undefined,
              () => setDialog(null),
            )
          }
        />
      )}
    </Stack>
  );
}
