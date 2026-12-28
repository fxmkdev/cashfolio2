import { BookNamesProvider } from "@/book-names-context";
import {
  createPendingStorySubmitState,
  pendingStorySubmission,
} from "../testing/pending-submission.story-helpers";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { EditAccountModal } from "./edit-account-modal";
import { AssetClassContext } from "../../classification-context";
import {
  accountGroupOptions,
  editAccountInitialValues,
  existingNodes,
} from "../testing/storybook-fixtures";

const meta = {
  title: "Components/Account Editors/Edit Account Modal",
  parameters: {
    docs: {
      story: { inline: false, iframeHeight: "640px" },
      description: {
        component:
          "Create or edit a financial account or category. typeDescriptor selects the domain; initialValues and editingId select edit mode. Supply available groups and classes plus onSubmit/onClose callbacks.",
      },
    },
  },
  tags: ["autodocs"],
  component: EditAccountModal,
  args: {
    opened: true,
    accountGroups: accountGroupOptions,
    typeDescriptor: "BALANCE",
    existingNodes,
    onClose: fn(),
    onSubmit: fn(async (): Promise<void> => undefined),
    onExitTransitionEnd: fn(),
  },
} satisfies Meta<typeof EditAccountModal>;

export default meta;

type Story = StoryObj<typeof meta>;

function getFieldControl(dialog: HTMLElement, label: string) {
  const labelElement = within(dialog).getByText(label, {
    selector: ".mantine-InputWrapper-label",
  });
  const wrapper = labelElement.closest(".mantine-InputWrapper-root");
  const control = wrapper?.querySelector("input, button");

  if (!(control instanceof HTMLElement)) {
    throw new Error(`Could not find control for ${label}`);
  }

  return control;
}

export const Create: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "New Account" });

    await waitFor(() => expect(dialog).toBeVisible());
    await waitFor(() => expect(getFieldControl(dialog, "Unit")).toBeVisible());
    await expect(getFieldControl(dialog, "Unit")).not.toBeDisabled();
    await expect(getFieldControl(dialog, "Currency")).not.toBeDisabled();
    await expect(
      within(dialog).getByRole("button", { name: "Statement Import Settings" }),
    ).toHaveAttribute("aria-expanded", "false");
  },
};

export const IncomeCategory: Story = {
  args: {
    typeDescriptor: "EQUITY-INCOME",
    accountGroups: [],
    existingNodes: [],
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      body.getByRole("dialog", { name: "New Category" }),
    ).toBeInTheDocument();
    await expect(body.getByPlaceholderText("e.g. Salary")).toBeInTheDocument();
    await expect(
      body.queryByLabelText("Opening Balance"),
    ).not.toBeInTheDocument();
  },
};

export const SharedNames: Story = {
  name: "Shared Names Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    initialValues: { ...editAccountInitialValues, name: "Checking" },
    editingId: "account-checking",
    existingNodes: [
      ...existingNodes,
      {
        id: "other",
        nodeType: "account",
        groupId: "group-cash",
        name: "Ahorros",
      },
    ],
  },
  decorators: [
    (Story) => (
      <BookNamesProvider
        data={{
          languages: ["en", "de", "es"],
          accounts: [
            {
              id: "account-checking",
              name: "Girokonto",
              nameTranslations: { en: "Checking" },
              groupId: "group-cash",
            },
          ],
          groups: [],
        }}
      >
        <Story />
      </BookNamesProvider>
    ),
  ],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(
      await body.findByRole("dialog", { name: "Edit Account" }),
    );
    await waitFor(() =>
      expect(dialog.getByRole("textbox", { name: /^Name/ })).toHaveValue(
        "Girokonto",
      ),
    );
    const trigger = dialog.getByRole("button", { name: "Translations" });
    await expect(dialog.getByText("English: Checking")).toBeVisible();
    await expect(trigger).toHaveTextContent("1");
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("textbox", { name: "English" }),
    ).toHaveValue("Checking");
    await waitFor(() =>
      expect(body.getByText("Default Name: Girokonto")).toBeVisible(),
    );
    const add = async (language: string) => {
      await userEvent.click(
        body.getByRole("button", { name: "Add Translation" }),
      );
      await userEvent.click(
        await body.findByRole("menuitem", { name: language }),
      );
      const field = await body.findByRole("textbox", { name: language });
      await waitFor(() => expect(field).toHaveFocus());
      return field;
    };
    await userEvent.type(await add("Español"), "Ahorros");
    await add("Deutsch");
    await expect(
      body.queryByRole("button", { name: "Add Translation" }),
    ).toBeNull();
    await userEvent.click(
      body.getByRole("button", { name: "Remove Deutsch Translation" }),
    );
    await waitFor(() =>
      expect(
        body.getByRole("button", { name: "Add Translation" }),
      ).toHaveFocus(),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(body.queryByRole("textbox", { name: "Español" })).toBeNull(),
    );
    await expect(args.onClose).not.toHaveBeenCalled();
    await expect(trigger).toHaveTextContent("2");
    const save = dialog.getByRole("button", { name: "Save" });
    await userEvent.click(save);
    const spanish = await body.findByRole("textbox", { name: "Español" });
    await waitFor(() => expect(spanish).toHaveFocus());
    await expect(spanish).toHaveValue("Ahorros");
    await expect(spanish).toHaveAttribute("aria-invalid", "true");
    await userEvent.clear(spanish);
    await userEvent.type(spanish, "Cuenta corriente");
    await userEvent.click(dialog.getByRole("textbox", { name: /^Name/ }));
    await waitFor(() =>
      expect(trigger).toHaveAttribute("aria-expanded", "false"),
    );
    await userEvent.click(save);
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Girokonto",
          nameTranslations: { en: "Checking", es: "Cuenta corriente" },
        }),
      ),
    );
  },
};

export const RenameWithTranslations: Story = {
  ...SharedNames,
  name: "Rename With Translations Interaction Test",
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const name = await body.findByRole("textbox", { name: /^Name/ });
    await waitFor(() => expect(name).toHaveValue("Girokonto"));
    await userEvent.clear(name);
    await userEvent.type(name, "Privatkonto");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Privatkonto",
          nameTranslations: undefined,
        }),
      ),
    );
  },
};

export const RemoveLastTranslation: Story = {
  ...SharedNames,
  name: "Remove Last Translation Interaction Test",
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await body.findByRole("button", { name: "Translations" }),
    );
    await userEvent.click(
      await body.findByRole("button", { name: "Remove English Translation" }),
    );
    await expect(body.queryByText("English: Checking")).toBeNull();
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Girokonto", nameTranslations: {} }),
      ),
    );
  },
};

export const Edit: Story = {
  args: {
    initialValues: editAccountInitialValues,
    editingId: "account-checking",
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Edit Account" });

    await waitFor(() => expect(dialog).toBeVisible());
    await waitFor(() => expect(getFieldControl(dialog, "Unit")).toBeVisible());
    await expect(getFieldControl(dialog, "Unit")).toBeDisabled();
    await expect(getFieldControl(dialog, "Currency")).toBeDisabled();
  },
};

export const ManagedPortfolioView: Story = {
  args: {
    initialValues: {
      ...editAccountInitialValues,
      name: "Managed Portfolio",
      groupId: undefined,
      trackingMethod: "TOTAL_PORTFOLIO_VALUE",
    },
    editingId: "portfolio",
  },
  name: "Managed Portfolio Playground",
  tags: ["!regression"],
  play: undefined,
};

export const ManagedPortfolio: Story = {
  ...ManagedPortfolioView,
  name: "Managed Portfolio Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Edit Account" });
    const tracking = within(dialog).getByRole("combobox", {
      name: "Tracking Method",
    });
    const helpText =
      /Track individual units, or an account’s total monetary value/;
    await expect(body.queryByText(helpText)).not.toBeInTheDocument();
    const helpButton = within(dialog).getByRole("button", {
      name: "Show Tracking Method Help",
    });
    await userEvent.click(helpButton);
    await waitFor(() => expect(body.getByText(helpText)).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(body.queryByText(helpText)).not.toBeInTheDocument(),
    );
    await expect(dialog).toBeVisible();
    await expect(args.onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(helpButton).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(body.getByText(helpText)).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(body.queryByText(helpText)).not.toBeInTheDocument(),
    );
    await expect(tracking).toHaveValue("Total Value");
    await expect(tracking).not.toBeDisabled();
    await userEvent.click(tracking);
    await userEvent.click(
      await body.findByRole("option", { name: "Individual Units" }),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ trackingMethod: "INDIVIDUAL_UNITS" }),
      ),
    );
  },
};

export const LiabilityOpeningDebtView: Story = {
  args: {
    initialValues: {
      ...editAccountInitialValues,
      name: "Credit Card",
      type: "BALANCE",
      openingBalance: -100,
      groupId: undefined,
      isCashAccount: false,
    },
    typeDescriptor: "BALANCE",
    editingId: "account-card",
  },
  name: "Liability Opening Debt Playground",
  tags: ["!regression"],
  play: undefined,
};

export const LiabilityOpeningDebt: Story = {
  ...LiabilityOpeningDebtView,
  name: "Liability Opening Debt Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Edit Account" });
    const balance = within(dialog).getByLabelText("Opening Balance");
    await expect(balance).toHaveValue("-100");
    await expect(balance).toHaveAccessibleDescription(
      "Positive for balances you own; negative for amounts you owe.",
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ type: "BALANCE", openingBalance: -100 }),
      ),
    );
  },
};

export const StatementImportSettingsView: Story = {
  args: {
    initialValues: {
      ...editAccountInitialValues,
      statementImportCsvFormat: {
        hasHeader: true,
        delimitersToGuess: [","],
        columns: ["date", "amount", "description"],
      },
    },
    editingId: "account-checking",
  },
  name: "Statement Import Settings Playground",
  tags: ["!regression"],
  play: undefined,
};

export const StatementImportSettings: Story = {
  ...StatementImportSettingsView,
  name: "Statement Import Settings Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Edit Account" });
    const settings = within(dialog).getByRole("button", {
      name: "Statement Import Settings",
    });
    const format = within(dialog).getByLabelText("Statement Import CSV Format");

    await expect(settings).toHaveAttribute("aria-expanded", "false");
    await expect(format).not.toBeVisible();
    await userEvent.click(settings);
    await waitFor(() => expect(format).toBeVisible());
    await expect(format).toHaveValue(
      JSON.stringify(args.initialValues?.statementImportCsvFormat, null, 2),
    );

    const updatedFormat = {
      hasHeader: false,
      delimitersToGuess: [";"],
      columns: ["date", "amount", "description"],
    };
    await userEvent.clear(format);
    await userEvent.paste(JSON.stringify(updatedFormat));
    await userEvent.click(settings);
    await waitFor(() => expect(format).not.toBeVisible());
    await userEvent.click(settings);
    await waitFor(() => expect(format).toBeVisible());
    await expect(format).toHaveValue(JSON.stringify(updatedFormat));
    await userEvent.click(settings);
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ statementImportCsvFormat: updatedFormat }),
      ),
    );
  },
};

export const CollapsedStatementImportError: Story = {
  ...Edit,
  name: "Collapsed Statement Import Error Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args, globals }) => {
    const german = globals.language === "de";
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", {
      name: german ? "Konto bearbeiten" : "Edit Account",
    });
    const settings = within(dialog).getByRole("button", {
      name: german
        ? "Einstellungen für den Kontoauszugsimport"
        : "Statement Import Settings",
    });
    const format = within(dialog).getByLabelText(
      german ? "CSV-Format für Kontoauszüge" : "Statement Import CSV Format",
    );

    await userEvent.click(settings);
    await waitFor(() => expect(format).toBeVisible());
    await userEvent.click(format);
    await userEvent.paste("invalid JSON");
    await userEvent.click(settings);
    await waitFor(() => expect(format).not.toBeVisible());
    await userEvent.click(
      within(dialog).getByRole("button", {
        name: german ? "Speichern" : "Save",
      }),
    );

    await waitFor(() =>
      expect(settings).toHaveAttribute("aria-expanded", "true"),
    );
    await waitFor(() => expect(format).toBeVisible());
    await expect(format).toHaveAttribute("aria-invalid", "true");
    await expect(format).toHaveValue("invalid JSON");
    await expect(
      within(dialog).getByText(
        german
          ? "Geben Sie das CSV-Format für den Kontoauszug als gültiges JSON an."
          : "Statement import CSV format must be valid JSON.",
      ),
    ).toBeVisible();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const ValidationSmoke: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);

    await userEvent.click(body.getByRole("button", { name: "Create" }));
    await expect(body.getByText("Name is required")).toBeInTheDocument();
  },
  name: "Validation Smoke Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const NestedAssetClassView: Story = {
  args: {
    initialValues: { ...editAccountInitialValues, assetClassId: "swiss" },
    editingId: "account-checking",
  },
  decorators: [
    (Story) => (
      <AssetClassContext.Provider
        value={[
          {
            id: "equities",
            name: "Equities",
            parentId: null,
            usesDefaultName: false,
            sortOrder: 0,
          },
          {
            id: "swiss",
            name: "Swiss Shares",
            parentId: "equities",
            usesDefaultName: false,
            sortOrder: 0,
          },
        ]}
      >
        <Story />
      </AssetClassContext.Provider>
    ),
  ],
  name: "Nested Asset Class Playground",
  tags: ["!regression"],
  play: undefined,
};

export const NestedAssetClass: Story = {
  ...NestedAssetClassView,
  name: "Nested Asset Class Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = within(
      await body.findByRole("dialog", { name: "Edit Account" }),
    );
    const input = dialog.getByRole("textbox", { name: "Asset Class" });
    await expect(input).toHaveValue("Swiss Shares");
    await userEvent.click(input);
    await userEvent.click(body.getByText("Equities", { exact: true }));
    await expect(input).toHaveValue("Equities");
    await userEvent.click(
      dialog.getByRole("button", { name: "Clear Asset Class" }),
    );
    await expect(input).toHaveValue("");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ assetClassId: null }),
      ),
    );
  },
};

export const PendingSubmitDisablesActions: Story = {
  args: {
    initialValues: editAccountInitialValues,
    editingId: "account-checking",
    onSubmit: fn(
      async () => await new Promise((resolve) => setTimeout(resolve, 150)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    // Keep submission pending through both clicks, even under coverage overhead.
    let finishSubmit = () => {};
    const pendingSubmit = new Promise<undefined>((resolve) => {
      finishSubmit = () => resolve(undefined);
    });
    args.onSubmit.mockImplementationOnce(() => pendingSubmit);

    const body = within(canvasElement.ownerDocument.body);
    const saveButton = body.getByRole("button", { name: "Save" });

    await userEvent.click(saveButton);
    await expect(saveButton).toBeDisabled();
    await expect(saveButton).toHaveAttribute("data-loading");

    await userEvent.click(saveButton);
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);

    finishSubmit();
    await waitFor(() => expect(saveButton).not.toBeDisabled());
    await expect(saveButton).not.toHaveAttribute("data-loading");
  },
  name: "Pending Submit Disables Actions Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const PendingState: Story = {
  args: {
    ...Edit.args,
    onSubmit: fn(pendingStorySubmission),
    submitState: createPendingStorySubmitState(),
  },
  parameters: {
    docs: {
      story: { autoplay: false },
      description: {
        story:
          "Pending is supplied directly through submitState. No submission runs on mount; controls are intentionally disabled.",
      },
    },
  },
  name: "Pending",
  tags: ["!regression"],
  play: undefined,
};

export const Pending: Story = {
  ...PendingState,
  args: { ...PendingState.args, submitState: undefined },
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

export const GermanStatementImportError: Story = {
  ...CollapsedStatementImportError,
  name: "German Statement Import Error Interaction Test",

  globals: { language: "de", locale: "en-CH" },
  parameters: {
    docs: {
      description: {
        story: "German CSV validation with Swiss English regional formatting.",
      },
    },
  },
};

export const GermanRename: Story = {
  ...Edit,
  globals: { language: "de" },
  name: "German Rename Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", {
      name: "Konto bearbeiten",
    });
    await expect(getFieldControl(dialog, "Währung")).toHaveValue(
      "CHF – Schweizer Franken",
    );
    const field = getFieldControl(dialog, "Name");
    await userEvent.clear(field);
    const save = within(dialog).getByRole("button", { name: "Speichern" });
    await userEvent.click(save);
    await expect(
      await within(dialog).findByText("Geben Sie einen Namen ein."),
    ).toBeVisible();
    await userEvent.type(field, "My Checking");
    await userEvent.click(save);
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ name: "My Checking" }),
      ),
    );
  },
};
