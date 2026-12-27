import { classIssue } from "@/shared/classification/classification-errors";
import { useTranslation } from "react-i18next";
import type { DisplayLanguage } from "@/i18n";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";
import {
  resolveClassChange,
  type ClassChange,
} from "@/shared/classification/class-change";
import { IconChevronDown, IconChevronRight } from "@tabler/icons-react";
import type { TreeSelectProps } from "@mantine/core";
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Radio,
} from "@mantine/core";
import { useState } from "react";
import type { ClassificationNode } from "@/shared/classification/asset-class";
import { AssetClassTreeSelect } from "@/components/controls/asset-class-tree-select";
import { validateClassificationChange } from "@/shared/classification/classification-rules";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
export type ManagedClass = ClassificationNode & {
  activeCount: number;
  archivedCount: number;
};
export type ClassDraft = { id?: string; name: string; parentId: string | null };
export type ClassSave = ClassChange;
// Mantine includes the nested chevron button in a parent's accessible name.
// Keep the option's name identical to its label. TreeSelect owns aria-expanded
// and the left/right arrow keys, so the extra pointer target is decorative.
const renderClassOption: TreeSelectProps["renderNode"] = ({
  node,
  hasChildren,
  expanded,
  expand,
}) => {
  if (!hasChildren) return null;
  const Chevron = expanded ? IconChevronDown : IconChevronRight;
  return (
    <>
      <ActionIcon
        component="span"
        aria-hidden="true"
        size="xs"
        variant="subtle"
        color="gray"
        onMouseDown={(event) => event.preventDefault()}
        onClick={expand}
      >
        <Chevron size={14} />
      </ActionIcon>
      {node.label}
    </>
  );
};

export function ClassDialog(props: {
  nodes: ManagedClass[];
  enabledLanguages?: DisplayLanguage[];
  draft: ClassDraft;
  deleting?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSave: (draft: ClassSave) => Promise<void>;
  onDelete: (id: string, replacementId: string | null) => Promise<void>;
  submitState?: ReturnType<typeof useDialogSubmitState>;
}) {
  const { t } = useTranslation("assetClasses");
  const defaults = translatedDefaults(t);
  const current = props.nodes.find((n) => n.id === props.draft.id);
  const [original] = useState(current);
  const defaultName = original && defaults.get(original.id);
  const [useDefault, setUseDefault] = useState(
    !!defaultName && !!original?.usesDefaultName,
  );
  const [name, setName] = useState(
      original?.usesDefaultName && defaultName ? defaultName : props.draft.name,
    ),
    [parentId, setParentId] = useState<string | null>(props.draft.parentId),
    [replacement, setReplacement] = useState<string | null>(null);
  const internalState = useDialogSubmitState({
    captureErrors: true,
    onRefreshConstraints: props.onRefresh,
  });
  const state = props.submitState ?? internalState;
  const parentNodes = props.nodes.filter((n) => {
    let id: string | null = n.id;
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      if (id === props.draft.id) return false;
      seen.add(id);
      id = props.nodes.find((node) => node.id === id)?.parentId ?? null;
    }
    return true;
  });
  const close = () => {
    if (!state.isSubmitting) props.onClose();
  };
  return (
    <Modal
      opened
      onClose={close}
      title={
        props.deleting
          ? t("deleteTitle")
          : props.draft.id
            ? t("editTitle")
            : t("newTitle")
      }
      closeOnEscape={!state.isSubmitting}
      closeOnClickOutside={!state.isSubmitting}
      withCloseButton={!state.isSubmitting}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (state.isSubmitting || state.isRefreshing || state.refreshError)
            return;
          void state.runSubmit(async () => {
            if (props.deleting) {
              if (replacement === null)
                throw classIssue("assetClassReplacement");
              await props.onDelete(
                props.draft.id!,
                replacement === "unclassified" ? null : replacement,
              );
            } else {
              const id = props.draft.id;
              const customName = name.trim();
              let change: ClassChange;
              if (id && useDefault && !original?.usesDefaultName) {
                change = {
                  id,
                  nameAction: "restore",
                  ...(parentId === original?.parentId ? {} : { parentId }),
                };
              } else if (
                id &&
                (useDefault ||
                  (!original?.usesDefaultName && original?.name === customName))
              ) {
                change = { id, nameAction: "keep", parentId };
              } else {
                change = {
                  id,
                  nameAction: "rename",
                  name: customName,
                  parentId,
                };
              }
              validateClassificationChange(
                props.nodes,
                { id, ...resolveClassChange(current, change) },
                props.enabledLanguages,
              );
              await props.onSave(change);
            }
            props.onClose();
          });
        }}
      >
        <Stack>
          {props.deleting ? (
            <>
              <Text>
                {t("confirmDelete", {
                  name:
                    assetClassDisplayNames(props.nodes, defaults).get(
                      props.draft.id!,
                    ) ?? props.draft.name,
                })}
              </Text>
              <Text size="sm">
                {t("reassign", {
                  active: current?.activeCount ?? 0,
                  archived: current?.archivedCount ?? 0,
                })}
              </Text>
              <AssetClassTreeSelect
                label={t("replacement")}
                placeholder={t("chooseReplacement")}
                allNodes={props.nodes}
                renderNode={renderClassOption}
                openOnFocus={false}
                searchable
                value={replacement}
                onChange={setReplacement}
                nodes={props.nodes.filter((n) => n.id !== props.draft.id)}
                unclassifiedValue="unclassified"
                disabled={state.isSubmitting}
              />
            </>
          ) : (
            <>
              {defaultName && (
                <Radio.Group
                  label={t("naming")}
                  value={useDefault ? "default" : "custom"}
                  onChange={(value) => setUseDefault(value === "default")}
                >
                  <Stack gap="xs" mt="xs">
                    <Radio
                      value="default"
                      disabled={state.isSubmitting}
                      label={
                        original?.usesDefaultName
                          ? t("defaultName")
                          : t("restore")
                      }
                      description={defaultName}
                    />
                    <Radio
                      value="custom"
                      disabled={state.isSubmitting}
                      label={t("customName")}
                      description={t("shared")}
                    />
                  </Stack>
                </Radio.Group>
              )}
              {!useDefault && (
                <TextInput
                  label={t("organize:name")}
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                  disabled={state.isSubmitting}
                  required
                  data-autofocus
                />
              )}
              <AssetClassTreeSelect
                label={t("parent")}
                allNodes={props.nodes}
                renderNode={renderClassOption}
                placeholder={t("common:topLevel")}
                openOnFocus={false}
                searchable
                clearable
                clearButtonProps={{ "aria-label": t("clearParent") }}
                value={parentId}
                onChange={setParentId}
                nodes={parentNodes}
                disabled={state.isSubmitting}
              />
            </>
          )}
          <MutationSubmitFeedback
            state={state}
            onRefreshConstraints={props.onRefresh}
          />
          <Group justify="end">
            <Button
              variant="subtle"
              onClick={close}
              disabled={state.isSubmitting}
            >
              {t("common:cancel")}
            </Button>
            <Button
              color={props.deleting ? "red" : undefined}
              type="submit"
              loading={state.isSubmitting}
              disabled={
                state.isRefreshing ||
                !!state.refreshError ||
                (props.deleting && replacement === null)
              }
            >
              {props.deleting ? t("common:delete") : t("save")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
