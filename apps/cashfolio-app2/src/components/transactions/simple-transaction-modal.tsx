import type { SimpleTransactionValues } from "@/shared/transactions/transaction-input";
import { isPositiveBookingAmount } from "@/shared/transactions/booking-amount";
import { useTranslation } from "react-i18next";
import { simpleTransactionError } from "./transaction-issue-message";
import { MutationSubmitFeedback } from "../dialogs/mutation-submit-feedback";
import {
  ActionIcon,
  Button,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useForm } from "@mantine/form";
import { useEffect, useRef } from "react";
import { IconArrowRight } from "@tabler/icons-react";
import {
  isExpenseAccount,
  isIncomeAccount,
  isOpeningBalancesAccount,
} from "../../shared/accounts/account-utils";
import {
  createDateInputValueFromUtcDay,
  formatDateInputValueAsUtcDayIsoString,
  formatUtcDateForLocale,
  getDateInputValueFormat,
  normalizeDateInputValue,
  normalizeDateInputValueToUtcDay,
  startOfLocalDay,
  startOfUtcDay,
} from "../../shared/date";
import { useDialogSubmitState } from "../../hooks/use-dialog-submit-state";
import type { AccountOption } from "@/shared/accounts/account-options";
import { AccountTreeSelect } from "../account-tree/account-tree-select";
import { DecimalTextInput } from "../controls/formatted-number-input";
import { useUserLocale } from "@/user-locale-context";
import { RESOURCE_LIMITS } from "../../shared/resources/resource-limits";

type SimpleTransactionDirection = SimpleTransactionValues["direction"];

export type SimpleTransactionInitialValues = {
  date?: Date;
  description: string;
  counterAccountId: string;
  amount: string;
  direction: SimpleTransactionDirection;
};

export type SimpleTransactionDraftValues = {
  date: Date | string | null;
  description: string;
  counterAccountId: string;
  amount: string | undefined;
  direction: SimpleTransactionDirection;
};

function getForcedDirection(
  account: AccountOption | undefined,
): SimpleTransactionDirection | null {
  if (isIncomeAccount(account)) return "DEBIT";
  if (isExpenseAccount(account)) return "CREDIT";
  return null;
}

export function createSimpleTransactionFormInitialValues(args: {
  initialValues?: SimpleTransactionInitialValues;
  today: Date;
}) {
  return {
    date: args.initialValues ? args.initialValues.date : args.today,
    description: args.initialValues?.description ?? "",
    counterAccountId: args.initialValues?.counterAccountId ?? "",
    amount: args.initialValues?.amount,
    direction:
      args.initialValues?.direction ?? ("DEBIT" as SimpleTransactionDirection),
  };
}

export function toSimpleTransactionSubmitDate(
  value: Date | string | null | undefined,
  fallback: Date,
  locale?: string,
): string {
  return (
    formatDateInputValueAsUtcDayIsoString(value, locale) ||
    formatDateInputValueAsUtcDayIsoString(fallback)
  );
}

type SimpleTransactionModalProps = {
  currentAccount: {
    id: string;
    label: string;
    entityLabel?: "Account" | "Category";
  };
  accounts: AccountOption[];
  accountBookStartDate: Date;
  initialValues?: SimpleTransactionInitialValues;
  autoFocusDate?: boolean;
  submitLabel?: string;
  onSwitchToSplit?: (draft: SimpleTransactionDraftValues) => void;
  onClose: () => void;
  onRefreshConstraints?: () => Promise<void>;
  onSubmittingChange?: (isSubmitting: boolean) => void;
  onSubmit: (values: SimpleTransactionValues) => Promise<void>;
};

function useSimpleTransactionForm({
  accounts,
  initialValues,
  today,
  accountBookStartDay,
}: Pick<SimpleTransactionModalProps, "accounts" | "initialValues"> & {
  today: Date;
  accountBookStartDay: Date;
}) {
  const { t } = useTranslation("transactions");
  const userLocale = useUserLocale();
  const accountBookStartDateLabel = formatUtcDateForLocale(
    accountBookStartDay,
    userLocale,
  );

  const form = useForm({
    mode: "controlled",
    initialValues: createSimpleTransactionFormInitialValues({
      initialValues,
      today,
    }),
    validate: {
      description: (value) =>
        value.length > RESOURCE_LIMITS.description
          ? t("descriptionLimit", {
              max: RESOURCE_LIMITS.description.toLocaleString(userLocale),
            })
          : null,
      date: (value) => {
        const date = normalizeDateInputValueToUtcDay(value, userLocale);
        if (!date) {
          return value ? t("invalidDate") : t("dateRequired");
        }
        if (startOfUtcDay(date) < accountBookStartDay) {
          return t("mutation:earlyDate", { date: accountBookStartDateLabel });
        }
        return null;
      },
      counterAccountId: (value) => {
        if (!value) return t("requiredAccount");
        const account = accounts.find((option) => option.value === value);
        if (!account) return t("common:missingAccount");
        return isOpeningBalancesAccount(account) ? t("mutation:opening") : null;
      },
      amount: (value) => {
        if (!isPositiveBookingAmount(value)) {
          return value && value !== "0" ? t("invalidAmount") : t("positive");
        }
        return null;
      },
    },
  });
  const formRef = useRef(form);
  formRef.current = form;

  const selectedAccount = accounts.find(
    (account) => account.value === form.values.counterAccountId,
  );
  const currentDirection = form.values.direction;
  const forcedDirection = getForcedDirection(selectedAccount);
  const forcedDirectionReason =
    forcedDirection === "DEBIT"
      ? t("incomeDirection")
      : forcedDirection === "CREDIT"
        ? t("expenseDirection")
        : null;

  useEffect(() => {
    if (forcedDirection && currentDirection !== forcedDirection) {
      formRef.current.setFieldValue("direction", forcedDirection);
    }
  }, [currentDirection, forcedDirection]);

  const missingCounterAccount =
    !!form.values.counterAccountId && !selectedAccount;
  return {
    form,
    selectedAccount,
    forcedDirection,
    forcedDirectionReason,
    missingCounterAccount,
  };
}

export function SimpleTransactionModal({
  currentAccount,
  accounts,
  accountBookStartDate,
  initialValues,
  autoFocusDate,
  submitLabel,
  onSwitchToSplit,
  onClose,
  onSubmittingChange,
  onSubmit,
  onRefreshConstraints,
}: SimpleTransactionModalProps) {
  const { t } = useTranslation("transactions");
  const userLocale = useUserLocale();
  const today = startOfLocalDay(new Date());
  const accountBookStartDay = startOfUtcDay(accountBookStartDate);
  const {
    form,
    selectedAccount,
    forcedDirection,
    forcedDirectionReason,
    missingCounterAccount,
  } = useSimpleTransactionForm({
    accounts,
    initialValues,
    today,
    accountBookStartDay,
  });
  const submitState = useDialogSubmitState({
    onSubmittingChange,
    captureErrors: true,
    onRefreshConstraints,
  });
  const { isSubmitting, runSubmit } = submitState;

  return (
    <form
      onSubmit={(event) =>
        form.onSubmit((values) =>
          runSubmit(async () => {
            await onSubmit({
              date: toSimpleTransactionSubmitDate(
                values.date,
                today,
                userLocale,
              ),
              description: values.description,
              counterAccountId: values.counterAccountId,
              amount: values.amount ?? "",
              direction: forcedDirection ?? values.direction,
            });
          }),
        )(event)
      }
    >
      <Stack gap="md">
        <MutationSubmitFeedback
          state={{
            ...submitState,
            submissionError: simpleTransactionError(
              submitState.submissionError,
            ),
          }}
          onRefreshConstraints={onRefreshConstraints}
        />
        <Group align="start" wrap="nowrap">
          <DateInput
            valueFormat={getDateInputValueFormat(userLocale)}
            dateParser={(value) =>
              createDateInputValueFromUtcDay(
                normalizeDateInputValue(value, userLocale),
              )
            }
            label={t("date")}
            w={180}
            minDate={accountBookStartDay}
            disabled={isSubmitting}
            data-autofocus={autoFocusDate || undefined}
            {...form.getInputProps("date")}
          />
          <TextInput
            label={t("description")}
            flex={1}
            disabled={isSubmitting}
            {...form.getInputProps("description")}
          />
          <DecimalTextInput
            label={t("amount")}
            w={220}
            disabled={isSubmitting}
            {...form.getInputProps("amount")}
          />
        </Group>

        <Group align="end" wrap="wrap">
          <Select
            label={
              currentAccount.entityLabel === "Category"
                ? t("currentCategory")
                : t("currentAccount")
            }
            data={[{ value: currentAccount.id, label: currentAccount.label }]}
            value={currentAccount.id}
            disabled
            style={{ flex: "1 1 16rem" }}
          />

          <Tooltip label={forcedDirectionReason ?? t("swap")}>
            <span>
              <ActionIcon
                mt={24}
                variant="default"
                size="lg"
                disabled={isSubmitting || forcedDirection !== null}
                onClick={() =>
                  form.setFieldValue(
                    "direction",
                    form.values.direction === "DEBIT" ? "CREDIT" : "DEBIT",
                  )
                }
                aria-label={t("swap")}
              >
                <IconArrowRight
                  size={18}
                  style={{
                    transform:
                      form.values.direction === "CREDIT"
                        ? undefined
                        : "rotate(180deg)",
                  }}
                />
              </ActionIcon>
            </span>
          </Tooltip>

          <AccountTreeSelect
            label={t("rebook:account")}
            accounts={accounts}
            style={{ flex: "1 1 16rem" }}
            disabled={isSubmitting}
            value={form.values.counterAccountId || null}
            error={form.errors.counterAccountId}
            onChange={(value) =>
              form.setFieldValue("counterAccountId", value ?? "")
            }
          />
        </Group>

        {selectedAccount?.archived === "account" && (
          <Text size="sm" role="status">
            {t("rebook:archivedAccount")}
          </Text>
        )}
        <Group justify="end">
          {onSwitchToSplit && (
            <Button
              type="button"
              variant="default"
              mr="auto"
              disabled={isSubmitting || missingCounterAccount}
              onClick={() =>
                onSwitchToSplit({
                  date: normalizeDateInputValueToUtcDay(
                    form.values.date,
                    userLocale,
                  ),
                  description: form.values.description,
                  counterAccountId: form.values.counterAccountId,
                  amount: form.values.amount,
                  direction: forcedDirection ?? form.values.direction,
                })
              }
            >
              {t("split")}
            </Button>
          )}
          <Button variant="subtle" onClick={onClose} disabled={isSubmitting}>
            {t("common:cancel")}
          </Button>
          <Button type="submit" loading={isSubmitting} disabled={isSubmitting}>
            {submitLabel ?? (initialValues ? t("save") : t("create"))}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
