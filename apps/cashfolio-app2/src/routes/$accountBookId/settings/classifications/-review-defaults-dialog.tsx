import {
  Button,
  Checkbox,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
} from "@mantine/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import type { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import type { DisplayLanguage } from "@/i18n";
import {
  classificationOptions,
  defaultAssetClassNodes,
  type ClassificationNode,
} from "@/shared/classification/asset-class";
import {
  missingAssetClasses,
  type MissingClass,
} from "@/shared/classification/asset-class-defaults";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";

export function ReviewDefaultsDialog({
  nodes,
  enabledLanguages,
  state,
  onRefresh,
  onClose,
  onAdd,
}: {
  nodes: ClassificationNode[];
  enabledLanguages?: DisplayLanguage[];
  state: ReturnType<typeof useDialogSubmitState>;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  onAdd: (ids: string[]) => Promise<void>;
}) {
  const { t } = useTranslation("assetClasses");
  const labels = translatedDefaults(t);
  const paths = new Map(
    classificationOptions(nodes, assetClassDisplayNames(nodes, labels)).map(
      ({ value, label }) => [value, label],
    ),
  );
  const missing = missingAssetClasses(nodes, enabledLanguages ?? ["en"]);
  const available = missing
    .filter((item) => !item.conflict && !item.blockedByParent)
    .map((item) => item.node.id);
  // A new version remounts this dialog after a stale submission. Require a fresh selection.
  const [selection, setSelection] = useState(
    () => new Set(state.submissionError ? [] : available),
  );
  const selected = available.filter((id) => selection.has(id));
  const pending = state.isSubmitting || state.isRefreshing;
  const disabled = pending || !!state.refreshError;
  const languages = { en: t("english"), de: t("german"), es: t("spanish") };

  function option({ node, conflict, blockedByParent }: MissingClass) {
    const { id, parentId } = node;
    return (
      <Checkbox
        key={id}
        label={labels.get(id)}
        checked={selected.includes(id)}
        disabled={disabled || !!conflict || blockedByParent}
        description={
          conflict
            ? t("skipped", {
                name: conflict.name,
                language: languages[conflict.language],
              })
            : blockedByParent
              ? t("parentBlocked")
              : undefined
        }
        onChange={(event) => {
          const next = new Set(selected);
          if (event.currentTarget.checked) {
            next.add(id);
            if (parentId && available.includes(parentId)) next.add(parentId);
          } else {
            next.delete(id);
            for (const child of missing)
              if (child.node.parentId === id) next.delete(child.node.id);
          }
          setSelection(next);
        }}
      />
    );
  }

  const close = () => {
    if (!pending) {
      state.clearSubmissionError();
      onClose();
    }
  };
  return (
    <Modal
      opened
      size="lg"
      title={t("review")}
      onClose={close}
      closeOnEscape={!pending}
      closeOnClickOutside={!pending}
      withCloseButton={!pending}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled || !selected.length) return;
          void state.runSubmit(() => onAdd(selected));
        }}
      >
        <Stack>
          {missing.length === 0 ? (
            <Text>{t("complete")}</Text>
          ) : (
            <>
              <Text size="sm">{t("reviewDescription")}</Text>
              <Checkbox
                label={t("selectAll")}
                disabled={disabled || !available.length}
                checked={
                  selected.length > 0 && selected.length === available.length
                }
                indeterminate={
                  selected.length > 0 && selected.length < available.length
                }
                onChange={(event) =>
                  setSelection(
                    new Set(event.currentTarget.checked ? available : []),
                  )
                }
              />
              <ScrollArea.Autosize mah="45dvh" offsetScrollbars>
                <Stack gap="md">
                  {defaultAssetClassNodes
                    .filter((node) => !node.parentId)
                    .map(({ id }) => {
                      const root = missing.find((item) => item.node.id === id);
                      const children = missing.filter(
                        (item) => item.node.parentId === id,
                      );
                      if (!root && !children.length) return null;
                      return (
                        <Stack
                          key={id}
                          gap="xs"
                          role="group"
                          aria-label={paths.get(id) ?? labels.get(id)}
                        >
                          {root ? (
                            option(root)
                          ) : (
                            <Text size="sm" fw={500}>
                              {paths.get(id)}
                            </Text>
                          )}
                          {children.length > 0 && (
                            <Stack pl="lg" gap="xs">
                              {children.map(option)}
                            </Stack>
                          )}
                        </Stack>
                      );
                    })}
                </Stack>
              </ScrollArea.Autosize>
            </>
          )}
          <MutationSubmitFeedback
            state={state}
            onRefreshConstraints={onRefresh}
            retryDisabled={!selected.length}
          />
          <Group justify="end">
            <Button variant="subtle" disabled={pending} onClick={close}>
              {missing.length ? t("common:cancel") : t("common:close")}
            </Button>
            {missing.length > 0 && (
              <Button
                type="submit"
                loading={state.isSubmitting}
                disabled={disabled || !selected.length}
              >
                {t("addDefaults", { count: selected.length })}
              </Button>
            )}
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
