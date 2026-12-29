import { useTranslation } from "react-i18next";
import { Button, Group, Stack, Text, TextInput, Tooltip } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconInfoCircle, IconTablePlus } from "@tabler/icons-react";
import {
  getDateInputValueFormat,
  normalizeDateInputValue,
} from "@/shared/date";
import { DataGrid } from "../../grid/data-grid";
import { MutationSubmitFeedback } from "../../dialogs/mutation-submit-feedback";
import { isEditableCell } from "../edit-transaction-modal-columns";
import type { useEditTransactionModalController } from "./controller";

type Model = ReturnType<typeof useEditTransactionModalController>;

export function EditTransactionModalView({
  props,
  form,
  submitState,
  grid,
  userLocale,
  accountBookStartDay,
  dateInputHandlers,
  handleSubmit,
}: Model) {
  const { t } = useTranslation("transactions");
  const { isSubmitting } = submitState;
  return (
    <form onSubmit={handleSubmit}>
      <Stack gap="md">
        <MutationSubmitFeedback
          state={submitState}
          onRefreshConstraints={props.onRefreshConstraints}
        />
        <Group align="start">
          <DateInput
            valueFormat={getDateInputValueFormat(userLocale)}
            dateParser={(value) => normalizeDateInputValue(value, userLocale)}
            w={140}
            label={
              <Group gap={4}>
                {t("date")}
                <Tooltip
                  label={t("dateHint")}
                  multiline
                  w={320}
                  position="bottom-start"
                >
                  <IconInfoCircle size={16} />
                </Tooltip>
              </Group>
            }
            disabled={isSubmitting}
            minDate={accountBookStartDay}
            data-autofocus={props.autoFocusDate || undefined}
            {...form.getInputProps("date")}
            {...dateInputHandlers}
          />
          <TextInput
            label={t("description")}
            {...form.getInputProps("description")}
            disabled={isSubmitting}
            flex="1"
          />
          <Button
            type="button"
            mt={24.8}
            variant="default"
            leftSection={<IconTablePlus size={16} />}
            disabled={isSubmitting}
            onClick={grid.onAdd}
          >
            {t("add")}
          </Button>
        </Group>
        <DataGrid
          ref={grid.gridRef}
          containerStyle={{ height: `calc(100vh - 30.5rem)` }}
          rowData={grid.bookingRows}
          getRowId={({ data }) => data.key}
          columnDefs={grid.columnDefs}
          rowDragManaged
          animateRows
          suppressMovableColumns
          onRowDragEnd={grid.onRowDragEnd}
          defaultColDef={{
            editable: !isSubmitting,
            resizable: false,
            sortable: false,
            suppressHeaderMenuButton: true,
            cellClassRules: {
              "ag-cell-disabled": (params) => {
                if (params.node.rowPinned || !params.data) return false;
                if (params.colDef.editable === false) return false;
                return !isEditableCell(params);
              },
            },
          }}
          onCellValueChanged={grid.onCellValueChanged}
          grandTotalRow="pinnedBottom"
          context={grid.context}
        />
        {grid.bookingRows.some((row) =>
          props.accounts.some(
            (option) =>
              option.value === row.account && option.archived === "account",
          ),
        ) && (
          <Text size="sm" role="status">
            {t("rebook:archivedAccount")}
          </Text>
        )}
        <Group justify="end">
          <Group>
            <Button
              variant="subtle"
              onClick={props.onClose}
              disabled={isSubmitting}
            >
              {t("common:cancel")}
            </Button>
            <Button
              type="submit"
              loading={isSubmitting}
              disabled={isSubmitting}
            >
              {props.submitLabel ??
                (props.initialValues ? t("save") : t("create"))}
            </Button>
          </Group>
        </Group>
      </Stack>
    </form>
  );
}
