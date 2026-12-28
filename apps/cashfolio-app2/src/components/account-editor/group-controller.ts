import type { NameTranslations } from "@/shared/name-translations";
import { useBookNames } from "@/book-names-context";
import { accountFieldError } from "@/components/account-tree/account-constraint";
import { useTranslation } from "react-i18next";
import {
  isCategoryAccount,
  getAccountConstraintMessage,
} from "@/shared/accounts/account-presentation";
import { isNotEmpty, useForm, type UseFormInput } from "@mantine/form";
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

type FormValues = {
  name?: string;
  nameTranslations?: NameTranslations;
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

export type EditAccountGroupModalProps = {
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
};

function getDescendantGroupIds(
  editingId?: string,
  existingNodes?: ExistingNode[],
) {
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
}

function useGroupValidation(
  {
    accountGroups,
    editingId,
    existingNodes,
    typeDescriptor,
  }: EditAccountGroupModalProps,
  descendantGroupIds: Set<string>,
): NonNullable<UseFormInput<FormValues>["validate"]> {
  const { t } = useTranslation("mutation");
  const names = useBookNames();
  return {
    name: (value, values) => {
      const siblingNames = existingNodes
        ?.filter(
          (n) =>
            n.nodeType === "accountGroup" &&
            n.parentId === values.parentGroupId &&
            n.id !== editingId,
        )
        .map((n) => names.groups.get(n.id) ?? n);
      return accountFieldError(
        getAccountConstraintMessage(
          validateAccountGroupName(
            value,
            siblingNames,
            values.nameTranslations,
          ),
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
  };
}

export function useAccountGroupEditor(props: EditAccountGroupModalProps) {
  const {
    opened,
    submitState: providedSubmitState,
    onClose,
    accountGroups,
    onSubmit,
    onRefreshConstraints,
    initialValues,
    defaultParentGroupId,
    existingNodes,
    editingId,
    typeDescriptor,
  } = props;
  const { t } = useTranslation("mutation");
  const names = useBookNames();
  const stored = editingId ? names.groups.get(editingId) : undefined;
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
  const descendantGroupIds = useMemo(
    () => getDescendantGroupIds(editingId, existingNodes),
    [editingId, existingNodes],
  );
  const validate = useGroupValidation(props, descendantGroupIds);

  const resetInitialValues = useMemo(
    () =>
      initialValues
        ? {
            ...toFormValues(initialValues),
            name: stored?.name ?? initialValues.name,
            nameTranslations: stored?.nameTranslations,
          }
        : { typeDescriptor, parentGroupId: defaultParentGroupId },
    [initialValues, stored, typeDescriptor, defaultParentGroupId],
  );
  const form = useForm<FormValues, AccountGroupTransformedFormValues>({
    mode: "uncontrolled",
    initialValues: resetInitialValues,
    validate,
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

  const handleSubmit = form.onSubmit((values) => {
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
  });
  return {
    isCategory,
    isEdit,
    form,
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
  };
}
