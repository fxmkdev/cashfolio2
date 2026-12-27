import { useBookColumns, useCanEditBook } from "@/components/book-role";
import { useTransactionRows } from "@/components/transactions/use-transaction-rows";
import {
  ledgerReturnSection,
  type LedgerReturnTarget,
} from "@/shared/navigation/ledger-navigation";
import { useTranslation } from "react-i18next";
import { useRef } from "react";
import { Anchor, Group } from "@mantine/core";
import { IconArrowLeft } from "@tabler/icons-react";
import { getAccountEntityLabel } from "@/shared/accounts/account-presentation";
import { UnarchiveMutationFeedback } from "@/components/dialogs/unarchive-mutation-feedback";
import {
  BulkTransactionToolbar,
  BulkTransactionDialogs,
} from "@/components/transactions/bulk-transaction-actions";
import { DataGrid } from "@/components/grid/data-grid";
import { PageShell } from "@/components/layout/page-shell";
import { LedgerPageHeader } from "./page-header";
import { LedgerAccountDialogs } from "./account-dialogs";
import { LedgerTransactionCreateDialogs } from "./transaction-create-dialogs";
import { LedgerTransactionEditDialog } from "./transaction-edit-dialog";
import { LedgerTransactionActionDialogs } from "./transaction-action-dialogs";
import type { LedgerPageViewProps } from "./page-view.types";
export type {
  TransactionBookingInput,
  TransactionMutationValues,
  SplitModalInitialValues,
  SimpleTransactionValues,
  EditMode,
  RebookingState,
  LedgerPageViewProps,
} from "./page-view.types";

export function LedgerPageView(props: LedgerPageViewProps) {
  const {
    returnNavigation,
    account,
    bulkActions: editActions,
    gainLossSection,
    rows: sourceRows,
    columnDefs,
    onRowDataUpdated,
  } = props;
  const canEdit = useCanEditBook();
  const bulkActions = canEdit ? editActions : undefined;
  const { t } = useTranslation("transactions");
  const rows = useTransactionRows(sourceRows);
  const gridAccountId = useRef(account.id);
  const entityLabel = getAccountEntityLabel(account);
  function returnLabel(target: LedgerReturnTarget) {
    switch (ledgerReturnSection(target.href)) {
      case "Accounts":
        return t("navigation:accounts");
      case "Transactions":
        return t("navigation:transactions");
      case "Report":
        return t("navigation:report");
      case "History":
        return t("navigation:history");
      case "Categories":
        return t("assetClasses:categories");
      default:
        return target.label;
    }
  }
  return (
    <PageShell>
      {returnNavigation && (
        <Anchor
          href={returnNavigation.target.href}
          size="sm"
          mb="sm"
          onClick={(event) => {
            if (
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            returnNavigation.onReturn();
          }}
        >
          <Group component="span" gap="xs" wrap="nowrap">
            <IconArrowLeft size={16} aria-hidden="true" />
            <span>
              {t("common:backToBook", {
                name: returnLabel(returnNavigation.target),
              })}
            </span>
          </Group>
        </Anchor>
      )}
      <LedgerPageHeader {...props} />
      <UnarchiveMutationFeedback
        isCategory={entityLabel === "Category"}
        recovery={props.unarchiveRecovery}
        onRefreshConstraints={props.onRefreshConstraints}
      />
      {bulkActions && <BulkTransactionToolbar actions={bulkActions} />}
      {gainLossSection}
      <DataGrid
        {...bulkActions?.gridProps}
        containerStyle={{ flex: 1, minHeight: 0 }}
        rowData={rows}
        columnDefs={useBookColumns(columnDefs)}
        defaultColDef={{ sortable: false, suppressHeaderMenuButton: true }}
        getRowId={({ data }) => data.id}
        onRowDataUpdated={(event) => {
          // A counterparty link reverses the accounts. Clear the old ledger's
          // Set Filters before reconciling selection or scrolling to the booking.
          if (gridAccountId.current !== account.id) {
            gridAccountId.current = account.id;
            event.api.destroyFilter("counterpartyAccounts");
            event.api.destroyFilter("unitIdentifier");
          }
          bulkActions?.gridProps.onRowDataUpdated?.(event);
          onRowDataUpdated?.(event);
        }}
      />
      {bulkActions && <BulkTransactionDialogs actions={bulkActions} />}
      {canEdit && (
        <>
          <LedgerTransactionCreateDialogs {...props} />
          <LedgerTransactionEditDialog {...props} />
          <LedgerAccountDialogs {...props} />
          <LedgerTransactionActionDialogs {...props} />
        </>
      )}
    </PageShell>
  );
}
