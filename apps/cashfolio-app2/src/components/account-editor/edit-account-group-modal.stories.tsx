import { BookNamesProvider } from "@/book-names-context";
import {
  createPendingStorySubmitState,
  pendingStorySubmission,
} from "../testing/pending-submission.story-helpers";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { EditAccountGroupModal } from "./edit-account-group-modal";
import {
  accountGroupOptions,
  editAccountGroupInitialValues,
  existingNodes,
} from "../testing/storybook-fixtures";

const meta = {
  title: "Components/Account Editors/Edit Account Group Modal",
  parameters: {
    docs: {
      story: { inline: false, iframeHeight: "640px" },
      description: {
        component:
          "Create or edit an account/category group. typeDescriptor determines the labels and allowed parent groups. Use initialValues and editingId for editing; onSubmit owns persistence.",
      },
    },
  },
  tags: ["autodocs"],
  component: EditAccountGroupModal,
  args: {
    opened: true,
    accountGroups: accountGroupOptions,
    typeDescriptor: "BALANCE",
    existingNodes,
    onClose: fn(),
    onSubmit: fn(async (): Promise<void> => undefined),
    onExitTransitionEnd: fn(),
  },
} satisfies Meta<typeof EditAccountGroupModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Create: Story = {};

export const ExpenseCategoryGroup: Story = {
  args: {
    typeDescriptor: "EQUITY-EXPENSE",
    accountGroups: [],
    existingNodes: [],
  },
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      body.getByRole("dialog", { name: "New Category Group" }),
    ).toBeInTheDocument();
    await expect(body.getByPlaceholderText("e.g. Housing")).toBeInTheDocument();
    await expect(
      body.getByLabelText("Parent Category Group"),
    ).toBeInTheDocument();
  },
};

export const Edit: Story = {
  args: {
    initialValues: editAccountGroupInitialValues,
    editingId: "group-cash",
  },
};

export const GroupTranslation: Story = {
  ...Edit,
  name: "Group Translation Interaction Test",
  tags: ["regression", "!autodocs"],
  decorators: [
    (Story) => (
      <BookNamesProvider
        data={{ languages: ["en", "de"], accounts: [], groups: [] }}
      >
        <Story />
      </BookNamesProvider>
    ),
  ],
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const name = await body.findByRole("textbox", { name: /^Name/ });
    await userEvent.clear(name);
    await userEvent.type(name, "Wallet");
    const trigger = body.getByRole("button", { name: "Translations" });
    await userEvent.click(trigger);
    await expect(
      await body.findByText("Default Name: Wallet"),
    ).toBeInTheDocument();
    const add = body.getByRole("button", { name: "Add Translation" });
    await userEvent.click(add);
    await expect(
      await body.findByRole("menuitem", { name: "Deutsch" }),
    ).toBeInTheDocument();
    await expect(body.queryByRole("menuitem", { name: "Español" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(add).toHaveFocus());
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(add);
    await userEvent.click(
      await body.findByRole("menuitem", { name: "Deutsch" }),
    );
    const german = await body.findByRole("textbox", { name: "Deutsch" });
    await waitFor(() => expect(german).toHaveFocus());
    await userEvent.type(german, "Geldbörse");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.click(trigger);
    await expect(
      await body.findByRole("textbox", { name: "Deutsch" }),
    ).toHaveValue("Geldbörse");
    await userEvent.click(body.getByRole("button", { name: "Cancel" }));
    await expect(args.onClose).toHaveBeenCalled();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

export const EditWithInheritedCashFlow: Story = {
  args: {
    editingId: "group-cash",
    initialValues: { ...editAccountGroupInitialValues, isCashAccount: true },
    accountGroups: accountGroupOptions.map((group) =>
      group.value === "group-assets"
        ? { ...group, isCashAccount: true }
        : group,
    ),
    onSubmit: fn(),
  },
};

export const RenameGroupWithInheritedCashFlow: Story = {
  ...EditWithInheritedCashFlow,
  name: "Rename Group With Inherited Cash Flow Interaction Test",
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const cashFlow = body.getByRole("checkbox", {
      name: "Include in Cash Flow",
    });
    await expect(cashFlow).toBeChecked();
    await expect(cashFlow).toBeDisabled();

    const name = body.getByRole("textbox", { name: /Name/ });
    await userEvent.clear(name);
    await userEvent.type(name, "Wallets");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Wallets",
        parentGroupId: "group-assets",
        isCashAccount: true,
      }),
    );
  },
  tags: ["regression", "!autodocs"],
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

export const PendingSubmitDisablesActions: Story = {
  args: {
    initialValues: editAccountGroupInitialValues,
    editingId: "group-cash",
    onSubmit: fn(
      async () => await new Promise((resolve) => setTimeout(resolve, 150)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    const saveButton = body.getByRole("button", { name: "Save" });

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
