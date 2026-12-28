import { TranslatableNameInput } from "@/components/controls/name-translations";
import { useTranslation } from "react-i18next";
import {
  Button,
  Group,
  Modal,
  NumberInput,
  Stack,
  Grid,
  Checkbox,
  Tooltip,
} from "@mantine/core";
import { AccountType } from "@/.prisma-client/enums";
import { isAccountGroupCompatible } from "@/shared/accounts/account-presentation";
import { MutationSubmitFeedback } from "../dialogs/mutation-submit-feedback";
import { GroupTreeSelect } from "../account-tree/group-tree-select";
import { CategoryTypeField } from "./category-type-field";
import {
  useAccountGroupEditor,
  type EditAccountGroupModalProps,
} from "./group-controller";
export type {
  AccountGroupInitialValues,
  AccountGroupTransformedFormValues,
} from "./group-controller";

export function EditAccountGroupModal(props: EditAccountGroupModalProps) {
  const {
    opened,
    onExitTransitionEnd,
    accountGroups,
    editingId,
    onRefreshConstraints,
  } = props;
  const { t } = useTranslation("accounts");
  const {
    isCategory,
    isEdit,
    form,
    translationError,
    submitState,
    isSubmitting,
    type,
    equityAccountSubtype,
    descendantGroupIds,
    cashAccountDisabledReason,
    cashAccountValue,
    cashAccountEditable,
    handleClose,
    handleSubmit,
  } = useAccountGroupEditor(props);
  return (
    <Modal
      opened={opened}
      onClose={handleClose}
      onExitTransitionEnd={onExitTransitionEnd}
      closeOnEscape={!isSubmitting}
      closeOnClickOutside={!isSubmitting}
      withCloseButton={!isSubmitting}
      title={
        isCategory
          ? isEdit
            ? t("accounts:editCategoryGroup")
            : t("accounts:newCategoryGroup")
          : isEdit
            ? t("accounts:editGroup")
            : t("accounts:newGroup")
      }
      closeButtonProps={{ "aria-label": t("common:close") }}
      size="lg"
    >
      <form onSubmit={handleSubmit}>
        <Stack gap="xl">
          <Grid>
            <Grid.Col span={isCategory ? 6 : 12}>
              <TranslatableNameInput
                label={t("organize:name")}
                name="name"
                withAsterisk
                placeholder={
                  isCategory ? t("accounts:housing") : t("accounts:bank")
                }
                {...form.getInputProps("name")}
                key={form.key("nameTranslations")}
                disabled={isSubmitting}
                initialTranslations={form.getValues().nameTranslations}
                translationError={
                  form.errors.name ? translationError : undefined
                }
                onTranslationsChange={(value) => {
                  if (translationError) form.clearFieldError("name");
                  form.setFieldValue("nameTranslations", value, {
                    forceUpdate: false,
                  });
                }}
              />
            </Grid.Col>
            {isCategory && (
              <Grid.Col span={6}>
                <CategoryTypeField {...form.getInputProps("typeDescriptor")} />
              </Grid.Col>
            )}
            <Grid.Col span={9}>
              <GroupTreeSelect
                label={
                  isCategory
                    ? t("accounts:parentCategory")
                    : t("accounts:parentGroup")
                }
                searchable
                clearable
                groups={accountGroups.filter(
                  (g) =>
                    isAccountGroupCompatible(
                      { type, equityAccountSubtype },
                      g,
                    ) &&
                    g.value !== editingId &&
                    !descendantGroupIds.has(g.value),
                )}
                {...form.getInputProps("parentGroupId")}
              />
            </Grid.Col>
            <Grid.Col span={3}>
              <NumberInput
                label={t("accounts:sort")}
                allowDecimal={false}
                {...form.getInputProps("sortOrder")}
              />
            </Grid.Col>
            {type === AccountType.BALANCE ? (
              <Grid.Col span={12}>
                <Tooltip
                  label={cashAccountDisabledReason}
                  disabled={!cashAccountDisabledReason}
                >
                  <span style={{ display: "inline-flex" }}>
                    <Checkbox
                      label={t("accounts:cashFlow")}
                      checked={cashAccountValue}
                      disabled={
                        !!cashAccountDisabledReason || !cashAccountEditable
                      }
                      onChange={(event) =>
                        form.setFieldValue(
                          "isCashAccount",
                          event.currentTarget.checked,
                        )
                      }
                    />
                  </span>
                </Tooltip>
              </Grid.Col>
            ) : null}
          </Grid>
          <MutationSubmitFeedback
            state={submitState}
            onRefreshConstraints={onRefreshConstraints}
          />
          <Group justify="end">
            <Button
              variant="subtle"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              {t("common:cancel")}
            </Button>
            <Button
              variant="filled"
              type="submit"
              loading={isSubmitting}
              disabled={isSubmitting}
            >
              {isEdit ? t("userSettings:save") : t("onboarding:create")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
