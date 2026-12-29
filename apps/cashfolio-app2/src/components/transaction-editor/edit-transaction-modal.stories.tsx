import { pendingStorySubmission } from "../testing/pending-submission.story-helpers";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { EditTransactionModal } from "./edit-transaction-modal";
import { Unit } from "../../.prisma-client/enums";
import {
  accountOptions,
  archivedBalanceAccount,
  editTransactionInitialValues,
} from "../testing/storybook-fixtures";

const meta = {
  title: "Components/Transaction Editors and Actions/Edit Transaction Modal",
  parameters: {
    docs: {
      story: { inline: false, iframeHeight: "640px" },
      description: {
        component:
          "Split transaction editor with a bookings grid. Supply accounts, currentAccountId, and the book start date. initialValues selects edit mode; onSubmit saves the draft and onRefreshConstraints supports recovery.",
      },
    },
  },
  tags: ["autodocs"],
  component: EditTransactionModal,
  decorators: [
    (Story) => (
      <Box maw={1200}>
        <Story />
      </Box>
    ),
  ],
  args: {
    accounts: accountOptions,
    accountBookStartDate: new Date("2026-01-04T00:00:00.000Z"),
    currentAccountId: "account-checking",
    onClose: fn(),
    onSubmit: fn(async (): Promise<void> => undefined),
  },
} satisfies Meta<typeof EditTransactionModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const Edit: Story = {
  args: {
    initialValues: editTransactionInitialValues,
  },
};

async function selectArchivedDestination(
  canvasElement: HTMLElement,
  name: RegExp,
) {
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  await userEvent.click(await canvas.findByText("Groceries (Expense)"));
  const input = await canvas.findByDisplayValue("Groceries (Expense)");
  await userEvent.clear(input);
  await userEvent.type(input, "Former");
  await userEvent.click(
    await body.findByRole("checkbox", { name: /Show Archived/ }),
  );
  await userEvent.click(await body.findByRole("option", { name: name }));
  return input;
}

export const ArchivedBalanceWarning: Story = {
  args: {
    initialValues: editTransactionInitialValues,
    accounts: [...accountOptions, archivedBalanceAccount],
  },
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const input = await selectArchivedDestination(
      canvasElement,
      /Former Savings/,
    );
    await expect(
      await canvas.findByText(/account will stay archived/),
    ).toBeVisible();
    await expect(input).toHaveValue("Former Savings");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          bookings: expect.arrayContaining([
            expect.objectContaining({
              accountId: archivedBalanceAccount.value,
            }),
          ]),
        }),
      ),
    );
  },
};

export const CancelArchivedBalanceEdit: Story = {
  args: ArchivedBalanceWarning.args,
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await selectArchivedDestination(canvasElement, /Former Savings/);
    await expect(
      await canvas.findByText(/account will stay archived/),
    ).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(await canvas.findByText("Groceries (Expense)")).toBeVisible();
    await expect(canvas.queryByText(/account will stay archived/)).toBeNull();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const ArchivedCategory: Story = {
  args: {
    initialValues: editTransactionInitialValues,
    accounts: [
      ...accountOptions,
      {
        ...accountOptions.find(
          (option) => option.value === "account-groceries",
        )!,
        value: "old",
        label: "Former Category",
        archived: "category",
      },
    ],
  },
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await selectArchivedDestination(canvasElement, /Former Category/);
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByText("Archived")).toBeVisible();
    await expect(canvas.queryByText(/account will stay archived/)).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          bookings: expect.arrayContaining([
            expect.objectContaining({ accountId: "old" }),
          ]),
        }),
      ),
    );
  },
};

const editCategoryUnitAndCurrency: Story["play"] = async ({
  canvasElement,
  args,
  globals,
}) => {
  const german = globals.language === "de";
  const canvas = within(canvasElement);
  const body = within(canvasElement.ownerDocument.body);
  await canvas.findByText("Groceries (Expense)");

  function categoryCell(column: string): HTMLElement {
    const row = canvas.getByText("Groceries (Expense)").closest(".ag-row");
    const cell = row?.querySelector<HTMLElement>(`[col-id="${column}"]`);
    if (!cell) throw new Error(`Missing category ${column} cell`);
    return cell;
  }

  async function selectCellOption(column: string, label: string) {
    const cell = categoryCell(column);
    await userEvent.click(cell);
    const input = await within(cell).findByRole("combobox");
    await userEvent.click(input);
    await userEvent.click(await body.findByRole("option", { name: label }));
    await userEvent.click(categoryCell("description"));
    await waitFor(() => expect(categoryCell(column)).toHaveTextContent(label));
  }

  await selectCellOption("unit", german ? "Krypto" : "Crypto");
  await selectCellOption("unit", german ? "Währung" : "Currency");
  await selectCellOption("ccy", "EUR");
  await userEvent.click(
    canvas.getByRole("button", { name: args.submitLabel ?? "Save" }),
  );
  await waitFor(() =>
    expect(args.onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        bookings: expect.arrayContaining([
          expect.objectContaining({
            accountId: "account-groceries",
            unit: Unit.CURRENCY,
            currency: "EUR",
            value: "84.5",
          }),
          expect.objectContaining({
            accountId: "account-checking",
            unit: Unit.CURRENCY,
            currency: "CHF",
            value: "-84.5",
          }),
        ]),
      }),
    ),
  );
};

export const CategoryUnitAndCurrencyEditingView: Story = {
  args: { initialValues: editTransactionInitialValues },
  name: "Category Unit And Currency Editing Playground",
  tags: ["!regression"],
  play: undefined,
};

export const CategoryUnitAndCurrencyEditing: Story = {
  ...CategoryUnitAndCurrencyEditingView,
  name: "Category Unit And Currency Editing Interaction Test",
  tags: ["regression", "!autodocs"],
  play: editCategoryUnitAndCurrency,
};

export const ImportedCategoryUnitAndCurrencyEditingView: Story = {
  args: {
    initialValues: editTransactionInitialValues,
    submitLabel: "Save Draft",
  },
  name: "Imported Category Unit And Currency Editing Playground",
  tags: ["!regression"],
  play: undefined,
};

export const ImportedCategoryUnitAndCurrencyEditing: Story = {
  ...ImportedCategoryUnitAndCurrencyEditingView,
  name: "Imported Category Unit And Currency Editing Interaction Test",
  tags: ["regression", "!autodocs"],
  play: editCategoryUnitAndCurrency,
};

export const CancelInteraction: Story = {
  ...Edit,
  name: "Cancel Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(args.onClose).toHaveBeenCalled();
  },
};

export const CreateWithCustomSubmitLabel: Story = {
  args: {
    submitLabel: "Create",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByRole("button", { name: "Create" })).toBeVisible();
  },
};

export const PendingSubmitDisablesActions: Story = {
  args: {
    initialValues: editTransactionInitialValues,
    onSubmit: fn(
      async () => await new Promise((resolve) => setTimeout(resolve, 150)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const saveButton = canvas.getByRole("button", { name: "Save" });

    await userEvent.click(saveButton);
    await expect(saveButton).toBeDisabled();
    await expect(saveButton).toHaveAttribute("data-loading");

    await userEvent.click(saveButton);
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(saveButton).not.toBeDisabled());
    await expect(saveButton).not.toHaveAttribute("data-loading");
  },
  name: "Pending Submit Disables Actions Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const SubmitCommitsActiveCell: Story = {
  args: { initialValues: editTransactionInitialValues, onDirtyChange: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const row = (await canvas.findByText("Groceries (Expense)")).closest(
      ".ag-row",
    );
    const cell = row?.querySelector<HTMLElement>('[col-id="description"]');
    if (!cell) throw new Error("Missing booking description cell");
    await userEvent.click(cell);
    const input = await within(cell).findByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "Pending booking note");
    await waitFor(() =>
      expect(args.onDirtyChange).toHaveBeenLastCalledWith(true),
    );
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          bookings: expect.arrayContaining([
            expect.objectContaining({
              accountId: "account-groceries",
              description: "Pending booking note",
            }),
          ]),
        }),
      ),
    );
  },
  name: "Submit Commits Active Cell Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const ProvisionalDateDirtyState: Story = {
  args: { onDirtyChange: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(args.onDirtyChange).toHaveBeenLastCalledWith(false),
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Date" }),
      "invalid",
    );
    await waitFor(() =>
      expect(args.onDirtyChange).toHaveBeenLastCalledWith(true),
    );
    await userEvent.tab();
    await waitFor(() =>
      expect(args.onDirtyChange).toHaveBeenLastCalledWith(false),
    );
  },
  name: "Provisional Date Dirty State Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const FailedSubmitRetainsDraft: Story = {
  args: {
    initialValues: editTransactionInitialValues,
    onSubmit: fn(async () => {
      throw new Error("Draft could not be saved.");
    }),
    onRefreshConstraints: fn(async () => undefined),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const description = canvas.getByRole("textbox", { name: "Description" });
    await userEvent.clear(description);
    await userEvent.type(description, "Retained draft");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The change could not be saved.",
    );
    await waitFor(() =>
      expect(args.onRefreshConstraints).toHaveBeenCalledTimes(1),
    );
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled(),
    );
    await expect(description).toHaveValue("Retained draft");
    await expect(canvas.getByText("Groceries (Expense)")).toBeVisible();
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Retained draft" }),
    );
  },
  name: "Failed Submit Retains Draft Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const PendingAfterSubmit: Story = {
  args: { ...Edit.args, onSubmit: fn(pendingStorySubmission) },
  parameters: {
    manualSetup:
      "Click Save to keep this prefilled split transaction pending. Remount the story to reset it.",
    docs: {
      story: { autoplay: false },
      description: {
        story:
          "Click Save to keep this prefilled split transaction pending. Remount the story to reset it.",
      },
    },
  },
  name: "Pending After Submit",
  tags: ["!regression"],
  play: undefined,
};

export const Pending: Story = {
  ...PendingAfterSubmit,
  name: "Pending Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    const submit = body.getByRole("button", { name: "Save" });
    await userEvent.click(submit);
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute("data-loading");
  },
};

export const SaveFailedAfterSubmit: Story = {
  parameters: {
    manualSetup:
      "Click Save to display the failed-save message. The draft remains editable; remount the story to reset it.",
    docs: {
      description: {
        story:
          "Click Save to display the failed-save message. The existing draft remains editable; remount the story to reset it.",
      },
    },
  },
  args: { ...FailedSubmitRetainsDraft.args },
  name: "Save Failed After Submit",
  tags: ["!regression"],
  play: undefined,
};

export const SaveFailed: Story = {
  ...SaveFailedAfterSubmit,
  name: "Save Failed Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "The change could not be saved.",
    );
    await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
  },
};

export const GermanImportedDraft: Story = {
  ...ImportedCategoryUnitAndCurrencyEditing,
  name: "German Imported Draft Interaction Test",
  globals: { language: "de", locale: "en-CH" },
  parameters: {
    docs: {
      description: {
        story:
          "German booking controls with Swiss English regional formatting.",
      },
    },
  },
  args: {
    ...ImportedCategoryUnitAndCurrencyEditingView.args,
    submitLabel: "Entwurf speichern",
  },
};

export const GermanSplitError: Story = {
  ...Edit,
  globals: { language: "de", locale: "en-CH" },
  tags: ["regression", "!autodocs"],
  args: {
    ...Edit.args,
    onSubmit: fn(async () => {
      throw {
        code: "transactionValidation",
        issues: [{ booking: 2, reason: "accountMismatch" }],
      };
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("Groceries (Expense)")).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Buchung hinzufügen" }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Speichern" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Buchung 2: Konto und Buchung müssen dieselbe Einheit verwenden.",
    );
    await expect(canvas.getByText("Groceries (Expense)")).toBeVisible();
  },
};
