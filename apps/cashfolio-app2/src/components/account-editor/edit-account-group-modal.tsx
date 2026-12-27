import { accountFieldError } from "@/components/account-tree/account-constraint";
import { useTranslation } from "react-i18next";
import { isAccountGroupCompatible } from "@/shared/accounts/account-presentation";
import {
  isCategoryAccount,
  getAccountConstraintMessage,
} from "@/shared/accounts/account-presentation";
import { MutationSubmitFeedback } from "../dialogs/mutation-submit-feedback";
import {
  Button,
  Group,
  Modal,
  NumberInput,
  Stack,
  TextInput,
  Grid,
  Select,
  Checkbox,
  Tooltip,
} from "@mantine/core";
import { isNotEmpty, useForm } from "@mantine/form";
import { useEffect, useMemo, useReducer, useRef } from "react";
import { AccountType, EquityAccountSubtype } from "../../.prisma-client/enums";
import {
  validateAccountGroupName,
  validateAccountGroupParentGroupId,
} from "../../shared/accounts/account-validation";
import { useDialogSubmitState } from "../../hooks/use-dialog-submit-state";
import {
  applyAccountGroupParentCashInheritance,
  getAccountGroupCashParentCompatibilityError,
  getCashAccountGroupDisabledReason,
  isRootCashAccountGroupEditable,
  resolveAccountGroupCashAccountFormValue,
  type AccountGroupOption,
  type ExistingNode,
} from "./account-cash-form-rules";
import { GroupTreeSelect } from "../account-tree/group-tree-select";

type FormValues = {
  name?: string;
  typeDescriptor?: "BALANCE" | `EQUITY-${EquityAccountSubtype}`;
  parentGroupId?: string;
  sortOrder?: number;
  isCashAccount?: boolean;
};

export type AccountGroupTransformedFormValues = FormValues & {
  type: AccountType;
  equityAccountSubtype?: EquityAccountSubtype;
};

export type AccountGroupInitialValues = {
  name: string;
  type: AccountType;
  equityAccountSubtype?: EquityAccountSubtype | null;
  parentGroupId?: string | null;
  sortOrder?: number | null;
  isCashAccount?: boolean | null;
};

function toFormValues(initial: AccountGroupInitialValues): FormValues {
  const typeDescriptor: FormValues["typeDescriptor"] =
    initial.type === AccountType.EQUITY && initial.equityAccountSubtype
      ? `${AccountType.EQUITY}-${initial.equityAccountSubtype}`
      : (initial.type as "BALANCE");

  return {
    name: initial.name,
    typeDescriptor,
    parentGroupId: initial.parentGroupId ?? undefined,
    sortOrder: initial.sortOrder ?? undefined,
    isCashAccount: initial.isCashAccount ?? false,
  };
}

function transformAccountGroupValues(
  values: FormValues,
): AccountGroupTransformedFormValues {
  const [type, equityAccountSubtype] = (values.typeDescriptor?.split("-") ??
    []) as [AccountType, EquityAccountSubtype?];

  return {
    ...values,
    type,
    isCashAccount:
      type === AccountType.BALANCE ? (values.isCashAccount ?? false) : false,
    ...(type === AccountType.EQUITY ? { equityAccountSubtype } : undefined),
  };
}

export function EditAccountGroupModal({
  opened,
  submitState: providedSubmitState,
  onClose,
  onExitTransitionEnd,
  accountGroups,
  onSubmit,
  onRefreshConstraints,
  initialValues,
  defaultParentGroupId,
  existingNodes,
  editingId,
  typeDescriptor,
}: {
  opened: boolean;
  submitState?: ReturnType<typeof useDialogSubmitState>;
  onClose: () => void;
  onRefreshConstraints?: () => Promise<void>;
  onExitTransitionEnd?: () => void;
  accountGroups: AccountGroupOption[];
  onSubmit: (values: AccountGroupTransformedFormValues) => void | Promise<void>;
  initialValues?: AccountGroupInitialValues;
  defaultParentGroupId?: string;
  existingNodes?: ExistingNode[];
  editingId?: string;
  typeDescriptor: FormValues["typeDescriptor"];
}) {
  const { t } = useTranslation("mutation");
  const isEdit = !!initialValues;
  const [, forceUpdate] = useReducer((x) => x + 1, 0);
  const internalSubmitState = useDialogSubmitState({
    captureErrors: true,
    formatErrorMessage: (message) =>
      getAccountConstraintMessage(
        message,
        typeDescriptor?.startsWith("EQUITY-") ? "categories" : "accounts",
      ) ?? message,
    onRefreshConstraints,
  });
  const submitState = providedSubmitState ?? internalSubmitState;
  const { isSubmitting, runSubmit, clearSubmissionError } = submitState;
  const descendantGroupIds = useMemo(() => {
    if (!editingId || !existingNodes) return new Set<string>();

    const childGroupsByParentId = new Map<string, string[]>();
    for (const node of existingNodes) {
      if (node.nodeType !== "accountGroup" || !node.parentId) continue;
      const currentChildren = childGroupsByParentId.get(node.parentId) ?? [];
      currentChildren.push(node.id);
      childGroupsByParentId.set(node.parentId, currentChildren);
    }

    const descendants = new Set<string>();
    const stack = [...(childGroupsByParentId.get(editingId) ?? [])];
    while (stack.length > 0) {
      const groupId = stack.pop();
      if (!groupId || descendants.has(groupId)) continue;
      descendants.add(groupId);
      stack.push(...(childGroupsByParentId.get(groupId) ?? []));
    }
    return descendants;
  }, [editingId, existingNodes]);

  const form = useForm<FormValues, AccountGroupTransformedFormValues>({
    mode: "uncontrolled",
    initialValues: initialValues
      ? toFormValues(initialValues)
      : { typeDescriptor, parentGroupId: defaultParentGroupId },
    validate: {
      name: (value, values) => {
        const siblingNames = existingNodes
          ?.filter(
            (n) =>
              n.nodeType === "accountGroup" &&
              n.parentId === values.parentGroupId &&
              n.id !== editingId,
          )
          .map((n) => n.name);
        return accountFieldError(
          getAccountConstraintMessage(
            validateAccountGroupName(value, siblingNames),
            typeDescriptor?.startsWith("EQUITY-") ? "categories" : "accounts",
          ),
          t,
        );
      },
      typeDescriptor: isNotEmpty(t("accounts:typeRequired")),
      parentGroupId: (value, values) =>
        (value && !accountGroups.some((group) => group.value === value)
          ? t("common:missingGroup")
          : null) ??
        accountFieldError(
          validateAccountGroupParentGroupId(value, {
            editingId,
            descendantGroupIds,
          }),
          t,
        ) ??
        accountFieldError(
          getAccountGroupCashParentCompatibilityError({
            type: transformAccountGroupValues(values).type,
            parentGroupId: value,
            groupId: editingId,
            accountGroups,
            existingNodes,
          }),
          t,
        ),
      isCashAccount: (value, values) => {
        // Nested groups inherit this setting and are validated through parentGroupId.
        if (!value || values.parentGroupId) return null;
        return accountFieldError(
          getCashAccountGroupDisabledReason({
            type: transformAccountGroupValues(values).type,
            groupId: editingId,
            existingNodes,
          }),
          t,
        );
      },
    },
    transformValues: transformAccountGroupValues,
    onValuesChange: (values: FormValues, previous: FormValues) => {
      if (
        values.parentGroupId !== previous.parentGroupId ||
        values.typeDescriptor !== previous.typeDescriptor
      ) {
        clearSubmissionError();
        forceUpdate();
      }
    },
  });
  const formRef = useRef(form);
  formRef.current = form;
  const resetInitialValues = useMemo(
    () =>
      initialValues
        ? toFormValues(initialValues)
        : { typeDescriptor, parentGroupId: defaultParentGroupId },
    [initialValues, typeDescriptor, defaultParentGroupId],
  );

  const initializedSession = useRef<string | null>(null);
  useEffect(() => {
    if (!opened) {
      initializedSession.current = null;
      return;
    }
    const session = `${editingId ?? "create"}/${typeDescriptor}/${defaultParentGroupId ?? "root"}`;
    if (initializedSession.current !== session) {
      initializedSession.current = session;
      const currentForm = formRef.current;
      currentForm.setInitialValues(resetInitialValues);
      currentForm.reset();
      clearSubmissionError();
      forceUpdate();
    }
  }, [
    opened,
    editingId,
    defaultParentGroupId,
    typeDescriptor,
    resetInitialValues,
    clearSubmissionError,
  ]);

  const { type, equityAccountSubtype } = transformAccountGroupValues(
    form.getValues(),
  );
  const parentGroupId = form.getValues().parentGroupId;
  const cashAccountEditable = isRootCashAccountGroupEditable({
    type,
    parentGroupId,
  });
  const cashAccountDisabledReason =
    accountFieldError(
      getCashAccountGroupDisabledReason({
        type,
        parentGroupId,
        groupId: editingId,
        existingNodes,
      }),
      t,
    ) ?? undefined;
  const cashAccountValue = resolveAccountGroupCashAccountFormValue({
    type,
    parentGroupId,
    isCashAccount: form.getValues().isCashAccount,
    accountGroups,
  });
  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  const isCategory = isCategoryAccount({ type, equityAccountSubtype });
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
      <form
        onSubmit={form.onSubmit((values) => {
          if (providedSubmitState?.refreshError) return;
          clearSubmissionError();
          return runSubmit(async () => {
            await onSubmit(
              applyAccountGroupParentCashInheritance(
                transformAccountGroupValues(values),
                accountGroups,
              ),
            );
          });
        })}
      >
        <Stack gap="xl">
          <Grid>
            <Grid.Col span={isCategory ? 6 : 12}>
              <TextInput
                label={t("organize:name")}
                name="name"
                withAsterisk
                placeholder={
                  isCategory ? t("accounts:housing") : t("accounts:bank")
                }
                {...form.getInputProps("name")}
              />
            </Grid.Col>
            {isCategory && (
              <Grid.Col span={6}>
                <Select
                  label={t("common:type")}
                  withAsterisk
                  withAlignedLabels
                  allowDeselect={false}
                  disabled
                  data={[
                    {
                      group: t("organize:categoriesLabel"),
                      items: [
                        {
                          value: `${AccountType.EQUITY}-${EquityAccountSubtype.INCOME}`,
                          label: t("accounts:income"),
                        },
                        {
                          value: `${AccountType.EQUITY}-${EquityAccountSubtype.EXPENSE}`,
                          label: t("accounts:expense"),
                        },
                      ],
                    },
                    {
                      group: t("accounts:system"),
                      items: [
                        {
                          value: `${AccountType.EQUITY}-${EquityAccountSubtype.OPENING_BALANCES}`,
                          label: t("accounts:openingBalances"),
                        },
                      ],
                    },
                  ]}
                  {...form.getInputProps("typeDescriptor")}
                />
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
