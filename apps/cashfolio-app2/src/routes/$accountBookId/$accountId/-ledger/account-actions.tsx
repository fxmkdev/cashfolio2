import { importDisabledMessage } from "../-statement-import/draft/account-options";
import { useAccountActionReason } from "@/components/account-tree/use-account-action-reason";
import { useTranslation } from "react-i18next";
import { Tooltip } from "@mantine/core";
import {
  IconArchive,
  IconArchiveOff,
  IconFileImport,
  IconPencil,
  IconSettings,
  IconTrash,
} from "@tabler/icons-react";
import {
  SplitButton,
  type SplitButtonMenuItem,
} from "@/components/controls/split-button";
import {
  getAccountManagementContext,
  isCategoryAccount,
} from "@/shared/accounts/account-presentation";
import type { LedgerPageViewProps } from "./page-view.types";
import classes from "./page-header.module.css";

export type LedgerAccountActionsProps = Pick<
  LedgerPageViewProps,
  | "account"
  | "accountEditDisabledReason"
  | "statementImportDisabledReason"
  | "accountArchivable"
  | "accountArchiveLabel"
  | "accountUnarchivable"
  | "accountUnarchiveLabel"
  | "accountDeletable"
  | "accountDeleteLabel"
  | "onManageCategory"
  | "onOpenAccountEdit"
  | "onOpenImportPage"
  | "onOpenArchiveAccount"
  | "onUnarchiveAccount"
  | "onOpenDeleteAccount"
  | "unarchiveRecovery"
>;

function useSecondaryActions(
  props: LedgerAccountActionsProps,
  isImportPrimary: boolean,
): SplitButtonMenuItem[] {
  const { t } = useTranslation("transactions");
  const reason = useAccountActionReason(
    getAccountManagementContext(props.account),
  );
  const { t: statement } = useTranslation("statement");
  const actions: SplitButtonMenuItem[] = [];
  if (isImportPrimary) {
    actions.push({
      key: "edit",
      label: t("common:edit"),
      disabledReason: reason(props.accountEditDisabledReason),
      disabled: !!props.accountEditDisabledReason,
      leftSection: <IconPencil size={16} />,
      onClick: props.onOpenAccountEdit,
    });
  }
  if (props.onManageCategory) {
    actions.push({
      key: "manage-category",
      label: t("manage"),
      leftSection: <IconSettings size={16} />,
      onClick: props.onManageCategory,
    });
  }
  if (
    !isCategoryAccount(props.account) &&
    props.statementImportDisabledReason
  ) {
    actions.push({
      key: "import-statement",
      label: t("statement:import"),
      disabledReason: importDisabledMessage(
        props.statementImportDisabledReason,
        statement,
      ),
      disabled: true,
      leftSection: <IconFileImport size={16} />,
      onClick: props.onOpenImportPage,
    });
  }
  return actions;
}

function useDangerActions(
  props: LedgerAccountActionsProps,
): SplitButtonMenuItem[] {
  const reason = useAccountActionReason(
    getAccountManagementContext(props.account),
  );
  const { t } = useTranslation("common");
  return [
    props.account.isActive
      ? {
          key: "archive",
          label: t("archive"),
          disabledReason: reason(props.accountArchiveLabel),
          disabled: !props.accountArchivable,
          color: "yellow",
          leftSection: <IconArchive size={16} />,
          onClick: props.onOpenArchiveAccount,
        }
      : {
          key: "unarchive",
          label: t("unarchive"),
          disabledReason: reason(props.accountUnarchiveLabel),
          disabled:
            !props.accountUnarchivable || props.unarchiveRecovery?.isPending,
          color: "blue",
          leftSection: <IconArchiveOff size={16} />,
          onClick: () => void props.onUnarchiveAccount(),
        },
    {
      key: "delete",
      label: t("delete"),
      disabledReason: reason(props.accountDeleteLabel),
      disabled: !props.accountDeletable,
      color: "red",
      leftSection: <IconTrash size={16} />,
      onClick: props.onOpenDeleteAccount,
    },
  ];
}

export function LedgerAccountActions(props: LedgerAccountActionsProps) {
  const { t } = useTranslation("transactions");
  const context = getAccountManagementContext(props.account);
  const reason = useAccountActionReason(context);
  const isImportPrimary =
    !isCategoryAccount(props.account) && !props.statementImportDisabledReason;
  const dangerActions = useDangerActions(props);
  const secondaryActions = useSecondaryActions(props, isImportPrimary);
  return (
    <Tooltip
      label={reason(props.accountEditDisabledReason) ?? t("common:edit")}
      disabled={isImportPrimary || !props.accountEditDisabledReason}
    >
      <span className={classes.action}>
        <SplitButton
          leftSection={
            isImportPrimary ? (
              <IconFileImport size={16} />
            ) : (
              <IconPencil size={16} />
            )
          }
          menuLabel={
            context === "categories"
              ? t("categoryActions")
              : t("accountActions")
          }
          onClick={
            isImportPrimary ? props.onOpenImportPage : props.onOpenAccountEdit
          }
          primaryDisabled={
            !isImportPrimary && !!props.accountEditDisabledReason
          }
          menuItems={[
            ...secondaryActions,
            ...(secondaryActions.length > 0
              ? [{ type: "divider" as const, key: "danger-actions-divider" }]
              : []),
            ...dangerActions,
          ]}
        >
          {isImportPrimary ? t("statement:import") : t("common:edit")}
        </SplitButton>
      </span>
    </Tooltip>
  );
}
