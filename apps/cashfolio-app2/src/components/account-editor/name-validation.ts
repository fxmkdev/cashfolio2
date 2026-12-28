import { useState } from "react";
import type { FormErrors } from "@mantine/form";
import { useTranslation } from "react-i18next";
import { useBookNames } from "@/book-names-context";
import { accountFieldError } from "@/components/account-tree/account-constraint";
import { getAccountConstraintMessage } from "@/shared/accounts/account-presentation";
import {
  validateAccountGroupName,
  validateAccountName,
} from "@/shared/accounts/account-validation";
import {
  nameConflictField,
  type NameTranslations,
} from "@/shared/name-translations";
import { isDisplayLanguage } from "@/shared/users/display-language";
import type { ExistingNode } from "./account-cash-form-rules";
import type { DisplayLanguage } from "@/i18n";

type NameValues = {
  name?: string;
  nameTranslations?: NameTranslations;
  groupId?: string;
  parentGroupId?: string;
};

export function useNameValidation(
  nodeType: ExistingNode["nodeType"],
  existingNodes: ExistingNode[] | undefined,
  editingId: string | undefined,
  typeDescriptor: string | undefined,
) {
  const { t } = useTranslation("mutation");
  const names = useBookNames();
  const [translationError, setTranslationError] = useState<{
    language: DisplayLanguage;
  }>();
  const group = nodeType === "accountGroup";
  const index = group ? names.groups : names.accounts;
  const validate = group ? validateAccountGroupName : validateAccountName;
  function siblings(values: NameValues) {
    return existingNodes
      ?.filter(
        (n) =>
          n.nodeType === nodeType &&
          n.id !== editingId &&
          (group
            ? n.parentId === values.parentGroupId
            : n.groupId === values.groupId),
      )
      .map((n) => index.get(n.id) ?? n);
  }

  function validateName(value: string | undefined, values: NameValues) {
    return accountFieldError(
      getAccountConstraintMessage(
        validate(value, siblings(values), values.nameTranslations),
        typeDescriptor?.startsWith("EQUITY-") ? "categories" : "accounts",
      ),
      t,
    );
  }

  function onInvalid(errors: FormErrors, values: NameValues) {
    const { name, nameTranslations } = values;
    if (errors.name && name && nameTranslations && !validate(name)) {
      for (const sibling of siblings(values) ?? []) {
        const field = nameConflictField({ name, nameTranslations }, sibling);
        if (!field) continue;
        if (isDisplayLanguage(field) && names.languages.includes(field)) {
          setTranslationError({ language: field });
          return;
        }
        break;
      }
    }
    setTranslationError(undefined);
  }
  return { validateName, onInvalid, translationError };
}
