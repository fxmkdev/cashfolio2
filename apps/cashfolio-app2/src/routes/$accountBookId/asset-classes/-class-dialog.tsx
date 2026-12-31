import { TranslatableNameInput } from "@/components/controls/name-translations";
import {
  readNameTranslations,
  type NameTranslations,
} from "@/shared/name-translations";
import { classConflictMessage } from "@/components/dialogs/mutation-message";
import { useUserLocale } from "@/user-locale-context";
import { descendants } from "@/shared/hierarchy-organize/tree";
import { classIssue } from "@/shared/classification/classification-errors";
import { useTranslation } from "react-i18next";
import type { DisplayLanguage } from "@/i18n";
import {
  assetClassDisplayNames,
  translatedDefaults,
  nameKey,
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

function draftChange(
  draft: ClassDraft,
  original: ClassificationNode | undefined,
  useDefault: boolean,
  name: string,
  parentId: string | null,
  translations: NameTranslations | undefined,
): ClassChange {
  const { id } = draft;
  if (id && useDefault && !original?.usesDefaultName) {
    return {
      id,
      nameAction: "restore",
      ...(parentId === draft.parentId ? {} : { parentId }),
    };
  }
  const customName = name.trim();
  if (
    id &&
    (useDefault ||
      (!translations &&
        !original?.usesDefaultName &&
        original?.name === customName))
  ) {
    return { id, nameAction: "keep", parentId };
  }
  return {
    id,
    nameAction: "rename",
    name: customName,
    ...(translations
      ? { nameTranslations: readNameTranslations(translations) }
      : {}),
    parentId,
  };
}

function NamingOptions({
  defaultName,
  originallyDefault,
  useDefault,
  setUseDefault,
  disabled,
}: {
  defaultName: string;
  originallyDefault?: boolean;
  useDefault: boolean;
  setUseDefault: (value: boolean) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("assetClasses");
  return (
    <Radio.Group
      label={t("naming")}
      value={useDefault ? "default" : "custom"}
      onChange={(value) => setUseDefault(value === "default")}
    >
      <Stack gap="xs" mt="xs">
        <Radio
          value="default"
          disabled={disabled}
          label={originallyDefault ? t("defaultName") : t("restore")}
          description={defaultName}
        />
        <Radio
          value="custom"
          disabled={disabled}
          label={t("customName")}
          description={t("shared")}
        />
      </Stack>
    </Radio.Group>
  );
}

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
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSave: (draft: ClassChange) => Promise<void>;
  onDelete?: (id: string, replacementId: string | null) => Promise<void>;
  submitState?: ReturnType<typeof useDialogSubmitState>;
}) {
  const { t, i18n } = useTranslation("assetClasses");
  const [translations, setTranslations] = useState<NameTranslations>();
  const { t: mutationT } = useTranslation("mutation");
  const locale = useUserLocale();
  const defaults = translatedDefaults(t);
  const current = props.nodes.find((n) => n.id === props.draft.id);
  const [original] = useState(current);
  const defaultName = original && defaults.get(original.id);
  const [useDefault, setUseDefault] = useState(
    !!defaultName && !!original?.usesDefaultName,
  );
  const [editedName, setName] = useState<string>();
  const name =
    editedName ??
    (original?.usesDefaultName && defaultName ? defaultName : props.draft.name);
  const [parentId, setParentId] = useState(props.draft.parentId);
  const [replacement, setReplacement] = useState<string | null>(null);
  const internalState = useDialogSubmitState({
    captureErrors: true,
    onRefreshConstraints: props.onRefresh,
  });
  const state = props.submitState ?? internalState;
  const draftTranslations = translations ?? original?.nameTranslations;
  const conflict = state.submissionError?.classConflict;
  const translatedName =
    conflict && draftTranslations?.[conflict.language]?.trim();
  const translationError =
    conflict &&
    translatedName &&
    nameKey(translatedName) === nameKey(conflict.name)
      ? conflict
      : undefined;
  const excluded = props.draft.id
    ? descendants(props.nodes, props.draft.id)
    : new Set<string>();
  const parentNodes = props.nodes.filter((node) => !excluded.has(node.id));
  const submit = () => {
    void state.runSubmit(async () => {
      if (props.onDelete) {
        if (replacement === null) throw classIssue("assetClassReplacement");
        await props.onDelete(
          props.draft.id!,
          replacement === "unclassified" ? null : replacement,
        );
      } else {
        const change = draftChange(
          props.draft,
          original,
          useDefault,
          name,
          parentId,
          translations,
        );
        validateClassificationChange(
          props.nodes,
          { id: change.id, ...resolveClassChange(current, change) },
          props.enabledLanguages,
        );
        await props.onSave(change);
      }
      props.onClose();
    });
  };
  const close = () => {
    if (!state.isSubmitting) props.onClose();
  };
  return (
    <Modal
      opened
      onClose={close}
      title={
        props.onDelete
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
          submit();
        }}
      >
        <Stack>
          {props.onDelete ? (
            <>
              <Text>
                {t("confirmDelete", {
                  name:
                    assetClassDisplayNames(
                      props.nodes,
                      defaults,
                      i18n.language,
                    ).get(props.draft.id!) ?? props.draft.name,
                })}
              </Text>
              <Text size="sm">
                {t("reassign", {
                  active: (current?.activeCount ?? 0).toLocaleString(locale),
                  archived: (current?.archivedCount ?? 0).toLocaleString(
                    locale,
                  ),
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
                <NamingOptions
                  defaultName={defaultName}
                  originallyDefault={original?.usesDefaultName}
                  useDefault={useDefault}
                  setUseDefault={(value) => {
                    state.clearSubmissionError();
                    setUseDefault(value);
                  }}
                  disabled={state.isSubmitting}
                />
              )}
              {!useDefault && (
                <TranslatableNameInput
                  label={t("organize:name")}
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                  required
                  data-autofocus
                  languages={props.enabledLanguages}
                  initialTranslations={draftTranslations}
                  translationError={translationError}
                  error={
                    translationError &&
                    classConflictMessage(translationError, mutationT)
                  }
                  onTranslationsChange={(next) => {
                    state.clearSubmissionError();
                    setTranslations(next);
                  }}
                  disabled={state.isSubmitting}
                />
              )}
              {useDefault &&
                !!Object.keys(original?.nameTranslations ?? {}).length && (
                  <Text c="orange" size="sm" role="alert">
                    {t("clearTranslations")}
                  </Text>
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
              color={props.onDelete ? "red" : undefined}
              type="submit"
              loading={state.isSubmitting}
              disabled={
                state.isRefreshing ||
                !!state.refreshError ||
                (!!props.onDelete && (replacement === null || !current))
              }
            >
              {props.onDelete ? t("common:delete") : t("save")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
