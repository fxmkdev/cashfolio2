import {
  Button,
  Checkbox,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
} from "@mantine/core";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import type { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import type { DisplayLanguage } from "@/i18n";
import {
  classificationPath,
  type ClassificationNode,
} from "@/shared/classification/asset-class";
import { missingAssetClasses } from "@/shared/classification/asset-class-defaults";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";

import {
  reviewGroups,
  toggleDefault,
  type ReviewOption,
} from "./-default-review";

function useDefaultReview(
  nodes: ClassificationNode[],
  enabledLanguages?: DisplayLanguage[],
) {
  const { t, i18n } = useTranslation("assetClasses");
  return useMemo(() => {
    const labels = translatedDefaults(t);
    const groups = reviewGroups(
      missingAssetClasses(nodes, enabledLanguages ?? ["en"]),
    );
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const names = assetClassDisplayNames(nodes, labels, i18n.language);
    const branches = groups.map(({ id, options }) => {
      const existing = byId.get(id);
      const path = existing && classificationPath(existing, byId, names);
      return { id, options, path };
    });
    const options = branches.flatMap((group) => group.options);
    const available = options
      .filter((item) => !item.conflict && !item.blockedByParent)
      .map((item) => item.node.id);
    return { labels, branches, options, available };
  }, [nodes, enabledLanguages, t, i18n.language]);
}

type Review = ReturnType<typeof useDefaultReview>;

function DefaultChoices({
  review,
  selected,
  disabled,
  onChange,
}: {
  review: Review;
  selected: string[];
  disabled: boolean;
  onChange: (ids: Set<string>) => void;
}) {
  const { t } = useTranslation("assetClasses");
  const { available, options, labels, branches } = review;
  const languages = { en: t("english"), de: t("german"), es: t("spanish") };
  function description({ conflict, blockedByParent }: ReviewOption) {
    if (conflict)
      return t("skipped", {
        name: conflict.name,
        language: languages[conflict.language],
      });
    if (blockedByParent) return t("parentBlocked");
  }
  return (
    <>
      <Text size="sm">{t("reviewDescription")}</Text>
      <Checkbox
        label={t("selectAll")}
        disabled={disabled || !available.length}
        checked={selected.length > 0 && selected.length === available.length}
        indeterminate={
          selected.length > 0 && selected.length < available.length
        }
        onChange={(event) =>
          onChange(new Set(event.currentTarget.checked ? available : []))
        }
      />
      <ScrollArea.Autosize mah="45dvh" offsetScrollbars>
        <Stack gap="md">
          {branches.map(({ id, options: items, path }) => (
            <Stack
              key={id}
              gap="xs"
              role="group"
              aria-label={path ?? labels.get(id)}
            >
              {path && (
                <Text size="sm" fw={500}>
                  {path}
                </Text>
              )}
              {items.map((item) => (
                <Checkbox
                  key={item.node.id}
                  ml={item.depth * 20}
                  label={labels.get(item.node.id)}
                  checked={selected.includes(item.node.id)}
                  disabled={disabled || !!item.conflict || item.blockedByParent}
                  description={description(item)}
                  onChange={(event) =>
                    onChange(
                      toggleDefault(
                        selected,
                        options,
                        item,
                        event.currentTarget.checked,
                      ),
                    )
                  }
                />
              ))}
            </Stack>
          ))}
        </Stack>
      </ScrollArea.Autosize>
    </>
  );
}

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
  const review = useDefaultReview(nodes, enabledLanguages);
  const { available, options } = review;
  // A new version remounts this dialog after a stale submission. Require a fresh selection.
  const [selection, setSelection] = useState(
    () => new Set(state.submissionError ? [] : available),
  );
  const selected = available.filter((id) => selection.has(id));
  const pending = state.isSubmitting || state.isRefreshing;
  const disabled = pending || !!state.refreshError;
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
          {options.length ? (
            <DefaultChoices
              review={review}
              selected={selected}
              disabled={disabled}
              onChange={setSelection}
            />
          ) : (
            <Text>{t("complete")}</Text>
          )}
          <MutationSubmitFeedback
            state={state}
            onRefreshConstraints={onRefresh}
            retryDisabled={disabled || !selected.length}
          />
          <Group justify="end">
            <Button variant="subtle" disabled={pending} onClick={close}>
              {options.length ? t("common:cancel") : t("common:close")}
            </Button>
            {options.length > 0 && (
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
