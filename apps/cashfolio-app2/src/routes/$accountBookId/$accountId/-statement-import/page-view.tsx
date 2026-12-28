import { importDisabledMessage } from "./draft/account-options";
import { useTranslation } from "react-i18next";
import {
  Button,
  Center,
  Group,
  Loader,
  Stack,
  Stepper,
  Text,
} from "@mantine/core";
import { IconFileUpload, IconTable } from "@tabler/icons-react";
import { StatementReviewGrid } from "./review-grid";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import { getStatementImportDisabledReason } from "./index";
import type { AccountOption } from "@/shared/accounts/account-options";
import { PageBreadcrumbs } from "@/components/navigation/page-breadcrumbs";
import { PageShell } from "@/components/layout/page-shell";
import { TopPageHeader } from "@/components/layout/top-page-header";
import type { AccountBookUnitUsage } from "@/shared/accounts/account-book-unit-usage";
import type { SubmitImport } from "./use-import-submission";
import type { LedgerAccount } from "../-ledger/page-types";
import type { StatementImportCsvFormat } from "./index";
import { StatementImportActions } from "./actions";
import { StatementImportDiscardModal } from "./discard-modal";
import { StatementImportEditModal } from "./edit-modal";
import {
  StatementImportFileControls,
  StatementImportParseErrors,
} from "./file-controls";
import { useStatementImportPageState } from "./page-state";

type StatementImportPageViewProps = {
  accountBookId: string;
  account: LedgerAccount;
  statementImportCsvFormat: StatementImportCsvFormat;
  accountBookStartDate: Date;
  accountOptions: AccountOption[];
  unitUsage: AccountBookUnitUsage;
  isSubmitting: boolean;
  period?: string;
  onSubmittingChange: (isSubmitting: boolean) => void;
  onSubmit: SubmitImport;
  onRefreshConstraints?: () => Promise<void>;
};

export function AccountStatementImportPageView({
  accountBookId,
  account,
  statementImportCsvFormat,
  accountBookStartDate,
  accountOptions,
  unitUsage,
  isSubmitting,

  period,
  onSubmittingChange,
  onSubmit,
  onRefreshConstraints,
}: StatementImportPageViewProps) {
  const { t } = useTranslation("statement");
  const state = useStatementImportPageState({
    accountBookId,
    account,
    statementImportCsvFormat,
    accountBookStartDate,
    accountOptions,
    isSubmitting,

    onSubmittingChange,
    onSubmit,
    onRefreshConstraints,
  });
  const disabledReason = getStatementImportDisabledReason(account);
  const activeStep = state.activeStep === "upload" ? 0 : 1;

  if (state.confirmed)
    return (
      <PageShell>
        <Text role="status">{t("notifications:imported")}</Text>
        {state.submitState.refreshError === "afterCommit" && (
          <>
            <Text role="alert">{t("refreshAfterImport")}</Text>
            <Button
              loading={state.submitState.isRefreshing}
              onClick={() =>
                void state.submitState.refreshConstraints("afterCommit")
              }
            >
              {t("refreshLedger")}
            </Button>
          </>
        )}
      </PageShell>
    );

  return (
    <PageShell>
      <TopPageHeader
        heading={
          <PageBreadcrumbs
            items={[
              {
                label: account.name,
                to: "/$accountBookId/$accountId",
                params: { accountBookId, accountId: account.id },
                search: { period },
                disabled: isSubmitting || state.isEditSubmitting,
              },
              { label: t("import") },
            ]}
          />
        }
      />

      <Stepper
        active={activeStep}
        flex={1}
        mih={0}
        styles={{
          root: {
            display: "flex",
            flexDirection: "column",
          },
          content: {
            display: "flex",
            flex: 1,
            flexDirection: "column",
            minHeight: 0,
          },
          steps: {
            alignSelf: "center",
            maxWidth: 640,
            width: "100%",
          },
        }}
        onStepClick={state.handleStepClick}
      >
        <Stepper.Step
          label={t("upload")}
          icon={<IconFileUpload size={18} />}
          allowStepSelect={
            !isSubmitting && !state.isEditSubmitting && !state.uncertain
          }
        >
          <Center flex={1} mih={240}>
            <Stack align="center" gap="md" w="100%">
              <StatementImportFileControls
                file={state.file}
                isSubmitting={isSubmitting}
                onFileChange={(nextFile) =>
                  void state.handleFileChange(nextFile)
                }
              />

              <StatementImportParseErrors parseErrors={state.parseErrors} />
              {state.isCheckingExistingBookings ? (
                <Group gap="xs" role="status">
                  <Loader size="sm" />
                  <Text size="sm" c="dimmed">
                    {t("checking")}
                  </Text>
                </Group>
              ) : null}
            </Stack>
          </Center>
        </Stepper.Step>

        <Stepper.Step
          label={t("review")}
          icon={<IconTable size={18} />}
          allowStepSelect={
            state.canReviewStatementImport &&
            !isSubmitting &&
            !state.isEditSubmitting
          }
        >
          <Stack gap="md" flex={1} mih={0}>
            <MutationSubmitFeedback
              state={state.submitState}
              onRefreshConstraints={state.refreshConstraints}
              onRetry={() => void state.handleImport()}
            />
            {state.uncertain && <Text>{t("checkLedger")}</Text>}
            {disabledReason && (
              <Text c="red" role="alert">
                {importDisabledMessage(disabledReason, t)}
              </Text>
            )}
            <Text size="sm" c="dimmed">
              {t("include")}
            </Text>
            <StatementReviewGrid
              state={state}
              onCellEditorDirtyChange={state.setIsReviewCellDirty}
            />

            <StatementImportActions
              draftsLength={state.drafts.length}
              includedCount={state.includedCount}
              importDisabled={state.importDisabled || !!disabledReason}
              isSubmitting={isSubmitting}
              onImport={() => void state.handleImport()}
            />
          </Stack>
        </Stepper.Step>
      </Stepper>

      <StatementImportDiscardModal
        opened={state.discardModalOpened}
        action={state.discardAction}
        onClose={state.closeDiscardModal}
        onConfirm={state.confirmDiscard}
      />

      <StatementImportEditModal
        onDirtyChange={state.setIsEditorDirty}
        account={account}
        accountBookStartDate={accountBookStartDate}
        accountOptions={accountOptions}
        editingDraft={state.editingDraft}
        isEditSubmitting={state.isEditSubmitting}
        unitUsage={unitUsage}
        onClose={state.closeEditDraft}
        onSaveDraft={state.handleSaveDraft}
        onSubmittingChange={state.setIsEditSubmitting}
      />
    </PageShell>
  );
}
