import { useBookNames } from "@/book-names-context";
import { csvFormatMessage } from "@/components/dialogs/csv-format-message";
import { accountFieldError } from "@/components/account-tree/account-constraint";
import { useTranslation } from "react-i18next";
import {
  type EditAccountModalProps,
  type FormValues,
  type TransformedFormValues,
} from "./types";
import { useId, useReducer, useRef, useMemo, useEffect, useState } from "react";
import { useDialogSubmitState } from "../../hooks/use-dialog-submit-state";
import { useForm, isNotEmpty } from "@mantine/form";
import {
  toFormValues,
  transformAccountValues,
  validateStatementImportCsvFormatFormValue,
} from "./values";
import { Unit, AccountType } from "../../.prisma-client/enums";
import {
  validateAccountName,
  validateAccountUnit,
  validateAccountCurrency,
  validateAccountCryptocurrency,
  validateAccountSymbol,
  validateAccountTradeCurrency,
} from "../../shared/accounts/account-validation";
import {
  getAccountCashParentCompatibilityError,
  isRootCashAccountEditable,
  getCashAccountDisabledReason,
  resolveAccountCashAccountFormValue,
  applyAccountGroupCashInheritance,
} from "./account-cash-form-rules";

import { getAccountConstraintMessage } from "@/shared/accounts/account-presentation";

export function useEditAccountModalController({
  opened,
  submitState: providedSubmitState,
  onClose,
  accountGroups,
  onSubmit,
  onRefreshConstraints,
  initialValues,
  defaultGroupId,
  existingNodes,
  editingId,
  typeDescriptor,
}: EditAccountModalProps) {
  const { t } = useTranslation("mutation");
  const names = useBookNames();
  const stored = editingId ? names.accounts.get(editingId) : undefined;
  const isEdit = !!initialValues;
  const statementImportCsvFormatInputId = useId();
  const [statementImportSettingsOpened, setStatementImportSettingsOpened] =
    useState(false);
  const [, forceUpdate] = useReducer((x) => x + 1, 0);
  const internalSubmitState = useDialogSubmitState({
    captureErrors: true,
    formatErrorMessage: (message) =>
      getAccountConstraintMessage(
        message,
        typeDescriptor.startsWith("EQUITY-") ? "categories" : "accounts",
      ) ?? message,
    onRefreshConstraints,
  });
  const submitState = providedSubmitState ?? internalSubmitState;
  const { isSubmitting, runSubmit, clearSubmissionError } = submitState;
  const resetInitialValues = useMemo(
    () =>
      initialValues
        ? {
            ...toFormValues(initialValues),
            name: stored?.name ?? initialValues.name,
            nameTranslations: stored?.nameTranslations,
          }
        : {
            assetClassId: null,
            trackingMethod: "INDIVIDUAL_UNITS" as const,
            unit: Unit.CURRENCY,
            typeDescriptor,
            groupId: defaultGroupId,
          },
    [initialValues, stored, typeDescriptor, defaultGroupId],
  );
  const form = useForm<FormValues, TransformedFormValues>({
    mode: "uncontrolled",
    initialValues: resetInitialValues,
    validate: {
      name: (value, values) => {
        const siblingNames = existingNodes
          ?.filter(
            (n) =>
              n.nodeType === "account" &&
              n.groupId === values.groupId &&
              n.id !== editingId,
          )
          .map((n) => names.accounts.get(n.id) ?? n);
        return accountFieldError(
          getAccountConstraintMessage(
            validateAccountName(value, siblingNames, values.nameTranslations),
            typeDescriptor.startsWith("EQUITY-") ? "categories" : "accounts",
          ),
          t,
        );
      },
      typeDescriptor: isNotEmpty(t("accounts:typeRequired")),
      groupId: (value, values) =>
        (value && !accountGroups.some((group) => group.value === value)
          ? t("common:missingGroup")
          : null) ??
        accountFieldError(
          getAccountCashParentCompatibilityError({
            accountType: transformAccountValues(values).type,
            accountUnit: values.unit,
            groupId: value,
            accountGroups,
          }),
          t,
        ),
      openingBalance: (value, values) => {
        if (values.typeDescriptor !== AccountType.BALANCE) {
          return null;
        }
        if (value == null || value === "") {
          return null;
        }
        return Number.isFinite(Number(value))
          ? null
          : t("accounts:invalidOpening");
      },
      unit: (value, values) =>
        accountFieldError(
          validateAccountUnit(value, transformAccountValues(values).type),
          t,
        ),
      currency: (value, values) =>
        accountFieldError(
          validateAccountCurrency(
            value,
            values.unit,
            transformAccountValues(values).type,
          ),
          t,
        ),
      cryptocurrency: (value, values) =>
        accountFieldError(
          validateAccountCryptocurrency(
            value,
            values.unit,
            transformAccountValues(values).type,
          ),
          t,
        ),
      symbol: (value, values) =>
        accountFieldError(
          validateAccountSymbol(
            value,
            values.unit,
            transformAccountValues(values).type,
          ),
          t,
        ),
      tradeCurrency: (value, values) =>
        accountFieldError(
          validateAccountTradeCurrency(
            value,
            values.unit,
            transformAccountValues(values).type,
          ),
          t,
        ),
      statementImportCsvFormat: (value, values) => {
        const issue = validateStatementImportCsvFormatFormValue(
          value,
          values.typeDescriptor,
        );
        return issue ? csvFormatMessage(issue, t) : null;
      },
    },
    transformValues: transformAccountValues,
    onValuesChange: (values: FormValues, previous: FormValues) => {
      if (
        values.unit !== previous.unit ||
        values.typeDescriptor !== previous.typeDescriptor ||
        values.groupId !== previous.groupId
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
    const session = `${editingId ?? "create"}/${typeDescriptor}/${defaultGroupId ?? "root"}`;
    if (initializedSession.current !== session) {
      initializedSession.current = session;
      const currentForm = formRef.current;
      currentForm.setInitialValues(resetInitialValues);
      currentForm.reset();
      setStatementImportSettingsOpened(false);
      clearSubmissionError();
      forceUpdate();
    }
  }, [
    opened,
    editingId,
    defaultGroupId,
    typeDescriptor,
    resetInitialValues,
    clearSubmissionError,
  ]);

  const { unit, type, equityAccountSubtype } = transformAccountValues(
    form.getValues(),
  );
  const canMarkAsCashAccount =
    type === AccountType.BALANCE && unit === Unit.CURRENCY;
  const groupId = form.getValues().groupId;
  const cashAccountEditable = isRootCashAccountEditable({
    type,
    unit,
    groupId,
  });
  const cashAccountDisabledReason =
    accountFieldError(
      getCashAccountDisabledReason({
        type,
        unit,
        groupId,
      }),
      t,
    ) ?? undefined;
  const cashAccountValue = resolveAccountCashAccountFormValue({
    type,
    unit,
    groupId,
    isCashAccount: form.getValues().isCashAccount,
    accountGroups,
  });
  const unitIdentityDisabled = isEdit;
  const handleClose = () => {
    if (isSubmitting) return;
    onClose();
  };

  const handleSubmit = form.onSubmit(
    (values) => {
      if (providedSubmitState?.refreshError) return;
      clearSubmissionError();
      return runSubmit(async () => {
        await onSubmit(applyAccountGroupCashInheritance(values, accountGroups));
      });
    },
    (errors) => {
      if (errors.statementImportCsvFormat) {
        setStatementImportSettingsOpened(true);
      }
    },
  );
  return {
    form,
    submitState,
    isSubmitting,
    isEdit,
    statementImportCsvFormatInputId,
    statementImportSettingsOpened,
    setStatementImportSettingsOpened,
    unit,
    type,
    equityAccountSubtype,
    canMarkAsCashAccount,
    cashAccountEditable,
    cashAccountDisabledReason,
    cashAccountValue,
    unitIdentityDisabled,
    handleClose,
    handleSubmit,
  };
}
