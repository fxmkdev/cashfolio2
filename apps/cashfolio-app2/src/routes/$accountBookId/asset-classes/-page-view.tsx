import { TopPageHeader } from "@/components/layout/top-page-header";
import type { ClassChange } from "@/shared/classification/class-change";
import { useUserLocale } from "@/user-locale-context";
import { assetClassSource } from "@/shared/classification/asset-class-defaults";
import { translatedDefaults } from "@/shared/classification/asset-class-names";
import { ReviewDefaultsDialog } from "./-review-defaults-dialog";
import { useTranslation } from "react-i18next";
import { useCanEditBook } from "@/components/book-role";
import { Alert, Box, Button, Group, Stack, Text, Title } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import type { ColDef } from "ag-grid-enterprise";
import { useMemo, useState } from "react";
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
  const defaults = translatedDefaults(t);
  return [
    {
      colId: "source",
      headerName: t("source"),
      initialWidth: 165,
      valueGetter: ({ data }) => {
        if (data?.nodeType !== "assetClass") return "";
        switch (assetClassSource(data).source) {
          case "custom":
            return t("custom");
          case "customized":
            return t("customized");
          case "default":
            return t("default");
        }
      },
      tooltipValueGetter: ({ data }) => {
        if (data?.nodeType !== "assetClass") return;
        const source = assetClassSource(data);
        if (source.source === "custom") return t("customDescription");
        const { original, renamed, moved } = source;
        const name = defaults.get(original.id);
        const parent = original.parentId
          ? defaults.get(original.parentId)
          : t("common:topLevel");
        return [
          renamed ? t("renamed", { name }) : t("usesDefaultName"),
          moved ? t("moved", { parent }) : undefined,
        ]
          .filter(Boolean)
          .join(" ");
      },
    },
    {
      colId: "accounts",
      headerName: t("accounts"),
      initialWidth: 230,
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
  onAddDefaults: (ids: string[], version: string) => Promise<void>;
  onRefresh: () => Promise<void>;
};
export function ClassificationsPageView(props: ClassificationsPageProps) {
  return <ClassificationsPageContent key={props.accountBookId} {...props} />;
}
function ClassificationsPageContent(props: ClassificationsPageProps) {
  const { t } = useTranslation("assetClasses");
  const columns = useClassColumns();
  const canEdit = useCanEditBook();
  const organizer = useHierarchyManagement({
    accountBookId: props.accountBookId ?? "storybook",
    page: "assetClasses",
    api: props.organizerApi,
    onSaved: () => {},
    refreshMetadata: props.onRefresh,
  });
  const [dialog, setDialog] = useState<ClassDraft | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [interactionBlocked, setInteractionBlocked] = useState(false);
  const snapshot = organizer.snapshot;
  const deleteRevision = snapshot?.deleteRevision;
  const blocked =
    organizer.blocked || interactionBlocked || !!dialog || reviewing;
  const nodes = useMemo(
    () =>
      snapshot?.nodes.filter((node) => node.nodeType === "assetClass") ??
      props.nodes,
    [snapshot, props.nodes],
  );
  return (
    <Stack flex={1} mih={0}>
      <Box>
        <TopPageHeader
          heading={<Title order={2}>{t("organize:classesLabel")}</Title>}
          actions={
            canEdit && (
              <Group justify="end">
                <Button
                  variant="default"
                  disabled={blocked}
                  onClick={() => {
                    organizer.submitState.clearSubmissionError();
                    setReviewing(true);
                  }}
                >
                  {t("review")}
                </Button>
                <Button
                  leftSection={<IconPlus size={16} />}
                  disabled={blocked}
                  onClick={() => setDialog({ name: "", parentId: null })}
                >
                  {t("newTitle")}
                </Button>
              </Group>
            )
          }
        />
        {canEdit && (
          <Text size="sm" c="dimmed">
            {t("description")}
          </Text>
        )}
      </Box>
      {organizer.loadError && (
        <Alert color="red" role="alert">
          {t("mutation:loadHierarchy")}
          <Button variant="subtle" onClick={() => void organizer.load()}>
            {t("mutation:retry")}
          </Button>
        </Alert>
      )}
      {snapshot && (
        <HierarchyOrganizer
          accountBookId={props.accountBookId ?? "storybook"}
          organizer={organizer}
          management={{
            editorOpened: !!dialog || reviewing,
            columns,
            onInteractionBlockedChange: setInteractionBlocked,
            onEdit: (node) =>
              setDialog(nodes.find((n) => n.id === node.id) ?? null),
            onAddChild: (node) => setDialog({ name: "", parentId: node.id }),
          }}
          renderLifecycleDialog={(target, close) =>
            target?.action === "delete" &&
            target.node.nodeType === "assetClass" &&
            deleteRevision ? (
              <ClassDialog
                draft={target.node}
                key={deleteRevision}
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
                    { replacementId, deleteRevision },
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
      {reviewing && snapshot && (
        <ReviewDefaultsDialog
          key={snapshot.version}
          nodes={nodes}
          enabledLanguages={snapshot.enabledLanguages}
          state={organizer.submitState}
          onRefresh={organizer.refresh}
          onClose={() => setReviewing(false)}
          onAdd={(ids) =>
            organizer.performEdit(
              () => props.onAddDefaults(ids, snapshot.version),
              undefined,
              () => setReviewing(false),
            )
          }
        />
      )}
      {dialog && (
        <ClassDialog
          draft={dialog}
          enabledLanguages={snapshot?.enabledLanguages}
          nodes={nodes}
          onClose={() => setDialog(null)}
          onRefresh={organizer.refresh}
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
