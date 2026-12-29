import { BookNamesProvider, useRefreshedBookData } from "@/book-names-context";
import type { BookNamesData } from "@/shared/accounts/book-names";
import type { ComponentProps } from "react";
import { pendingStorySubmission } from "../testing/pending-submission.story-helpers";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { RebookBookingModal } from "./rebook-booking-modal";

const targetAccounts = [
  { value: "account-savings", label: "Savings (CHF)" },
  { value: "account-cash", label: "Cash (CHF)" },
];

const meta = {
  title: "Components/Transaction Editors and Actions/Rebook Booking Modal",
  parameters: {
    docs: {
      story: { inline: false, iframeHeight: "640px" },
      description: {
        component:
          "Move bookings to an eligible account/category. targetAccounts contains valid destinations; disabledReason explains when none are eligible. onSubmit receives the chosen target account ID.",
      },
    },
  },
  tags: ["autodocs"],
  component: RebookBookingModal,
  args: {
    targetAccounts,
    onClose: fn(),
    onSubmit: fn(async (): Promise<void> => undefined),
  },
} satisfies Meta<typeof RebookBookingModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Account or Category")).toHaveValue("");
  },
};

export const NoEligibleTarget: Story = {
  args: {
    targetAccounts: [],
    disabledReason: "No eligible target account is available.",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Rebook" })).toBeDisabled();
  },
};

export const SubmitAndCancel: Story = {
  ...Default,
  name: "Submit And Cancel Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const targetAccountInput = canvas.getByLabelText("Account or Category");

    await userEvent.click(targetAccountInput);
    await userEvent.click(await body.findByText("Savings (CHF)"));
    await expect(targetAccountInput).toHaveValue("Savings (CHF)");
    await userEvent.type(targetAccountInput, "{enter}");
    await expect(args.onSubmit).toHaveBeenCalledWith({
      targetAccountId: "account-savings",
    });

    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(args.onClose).toHaveBeenCalled();
  },
};

const originalNames: BookNamesData = {
  languages: ["en", "de"],
  accounts: [
    {
      id: "account-cash",
      name: "Bargeld",
      nameTranslations: { en: "Cash" },
      groupId: null,
    },
  ],
  groups: [],
};

function RebookWithRefresh(props: ComponentProps<typeof RebookBookingModal>) {
  const { data, refresh } = useRefreshedBookData(
    props.targetAccounts,
    async () => [
      {
        value: "account-cash",
        label: "Geldbörse",
        treePath: ["Accounts", "Vermögen"],
      },
    ],
  );
  return (
    <RebookBookingModal
      {...props}
      targetAccounts={data}
      onRefreshConstraints={refresh}
    />
  );
}

export const RefreshTranslatedTarget: Story = {
  name: "Refresh Translated Target Interaction Test",
  tags: ["regression", "!autodocs"],
  args: {
    targetAccounts: [
      { value: "account-cash", label: "Bargeld", treePath: ["Accounts"] },
    ],
    onSubmit: fn(async () => {
      throw new Error("Save failed");
    }),
  },
  render: (args) => (
    <BookNamesProvider
      data={originalNames}
      loadNames={async () => ({
        languages: ["en", "de"],
        accounts: [
          {
            id: "account-cash",
            name: "Geldbörse",
            nameTranslations: { en: "Wallet" },
            groupId: "assets",
          },
        ],
        groups: [
          {
            id: "assets",
            name: "Vermögen",
            nameTranslations: { en: "Assets" },
            parentGroupId: null,
          },
        ],
      })}
    >
      <RebookWithRefresh {...args} />
    </BookNamesProvider>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const target = canvas.getByLabelText("Account or Category");
    await userEvent.click(target);
    await userEvent.type(target, "Cash");
    await userEvent.click(await body.findByRole("option", { name: "Cash" }));
    await userEvent.click(canvas.getByRole("button", { name: "Rebook" }));
    await expect(await canvas.findByRole("alert")).toBeVisible();
    await waitFor(() => expect(target).toHaveValue("Wallet"));
    await expect(args.onClose).not.toHaveBeenCalled();
    await userEvent.click(target);
    await userEvent.clear(target);
    await userEvent.type(target, "Assets / Wallet");
    await expect(
      await body.findByRole("option", { name: "Wallet" }),
    ).toBeVisible();
  },
};

export const EnterSubmitPendingGuard: Story = {
  args: {
    onSubmit: fn(
      async () => await new Promise((resolve) => setTimeout(resolve, 150)),
    ),
  },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const targetAccountInput = canvas.getByLabelText("Account or Category");

    await userEvent.click(targetAccountInput);
    await userEvent.click(await body.findByText("Savings (CHF)"));
    await userEvent.type(targetAccountInput, "{enter}{enter}");

    const submitButton = canvas.getByRole("button", { name: "Rebook" });
    await expect(submitButton).toBeDisabled();
    await expect(submitButton).toHaveAttribute("data-loading");
    await expect(args.onSubmit).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(submitButton).not.toBeDisabled());
    await expect(submitButton).not.toHaveAttribute("data-loading");
  },
  name: "Enter Submit Pending Guard Interaction Test",
  tags: ["regression", "!autodocs"],
};

export const PendingAfterSubmit: Story = {
  args: { ...{}, onSubmit: fn(pendingStorySubmission) },
  parameters: {
    manualSetup:
      "Select Savings (CHF) in Account or Category, then click Rebook. The submission remains pending until you remount the story.",
    docs: {
      story: { autoplay: false },
      description: {
        story:
          "Select Savings (CHF) in Account or Category, then click Rebook. The submission remains pending until you remount the story.",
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
    await userEvent.click(body.getByLabelText("Account or Category"));
    await userEvent.click(await body.findByText("Savings (CHF)"));
    const submit = body.getByRole("button", { name: "Rebook" });
    await userEvent.click(submit);
    await expect(submit).toBeDisabled();
    await expect(submit).toHaveAttribute("data-loading");
  },
};

export const ArchivedDestination: Story = {
  render: (args) => (
    <BookNamesProvider
      data={{
        languages: ["en", "de"],
        accounts: [{ id: "travel", name: "Travel Card", groupId: "cards" }],
        groups: [
          { id: "bank", name: "Bank", parentGroupId: null, isActive: true },
          {
            id: "cards",
            name: "Karten",
            nameTranslations: { en: "Cards" },
            parentGroupId: "bank",
            isActive: false,
          },
        ],
      }}
    >
      <RebookBookingModal {...args} />
    </BookNamesProvider>
  ),
  args: {
    targetAccounts: [
      ...targetAccounts,
      {
        value: "travel",
        label: "Travel Card",
        treePath: ["Accounts"],
        archived: "account",
      },
    ],
  },
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const input = canvas.getByLabelText("Account or Category");
    await userEvent.type(input, "Travel");
    await expect(
      body.queryByRole("option", { name: /Travel Card/ }),
    ).toBeNull();
    const toggle = await body.findByRole("checkbox", { name: /Show Archived/ });
    await expect(toggle).not.toBeChecked();
    await userEvent.click(body.getByText(/Show Archived/));
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue("Travel");
    await expect(toggle).toBeChecked();
    await userEvent.click(body.getByText(/Show Archived/));
    await expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await expect(input).toHaveFocus();
    await expect(input).toHaveValue("Travel");
    await expect(
      body.getByRole("option", { name: /Bank/ }),
    ).not.toHaveTextContent("Archived");
    const group = body.getByRole("option", { name: /Cards.*Archived/i });
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await expect(within(group).getByRole("button")).toBeVisible();
    await userEvent.click(
      await body.findByRole("option", { name: /Travel Card.*Archived/i }),
    );
    await expect(canvas.getByText(/account will stay archived/)).toBeVisible();
    await expect(input).toHaveValue("Travel Card");
    await userEvent.click(canvas.getByRole("button", { name: "Rebook" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      targetAccountId: "travel",
      allowArchivedTarget: true,
    });
  },
};

export const HighlightedDestination: Story = {
  args: {
    targetAccounts: [
      { value: "old", label: "Former Savings", archived: "account" },
      { value: "current", label: "Savings" },
    ],
  },
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const input = canvas.getByLabelText("Account or Category");
    await userEvent.type(input, "Sav");
    await userEvent.keyboard("{ArrowDown}");
    const savings = body.getByRole("option", { name: "Savings" });
    await expect(savings).toHaveAttribute("data-combobox-selected");
    await userEvent.keyboard("{Alt>}[KeyA]{/Alt}");
    await expect(
      body.getByRole("option", { name: /Former Savings/ }),
    ).toBeVisible();
    await expect(savings).toHaveAttribute("data-combobox-selected");
    await userEvent.keyboard("{Enter}");
    await expect(input).toHaveValue("Savings");
    await userEvent.click(canvas.getByRole("button", { name: "Rebook" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      targetAccountId: "current",
    });
  },
};

export const HiddenDestination: Story = {
  args: HighlightedDestination.args,
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const input = canvas.getByLabelText("Account or Category");
    await userEvent.type(input, "Sav");
    await userEvent.keyboard("{Alt>}[KeyA]{/Alt}{ArrowDown}");
    await expect(
      body.getByRole("option", { name: /Former Savings/ }),
    ).toHaveAttribute("data-combobox-selected");
    await userEvent.click(body.getByText(/Show Archived/));
    await expect(
      body.queryByRole("option", { name: /Former Savings/ }),
    ).toBeNull();
    await userEvent.keyboard("{Enter}");
    await expect(input).toHaveValue("Sav");
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(input).toHaveValue("Savings");
  },
};

export const OnlyArchivedCategory: Story = {
  args: {
    targetAccounts: [
      { value: "old", label: "Business Travel", archived: "category" },
    ],
  },
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const input = canvas.getByLabelText("Account or Category");
    await userEvent.click(input);
    await userEvent.keyboard("{Alt>}[KeyA]{/Alt}");
    await expect(
      await body.findByRole("option", { name: /Business Travel/ }),
    ).toBeVisible();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(input).toHaveValue("Business Travel");
    await expect(args.onSubmit).not.toHaveBeenCalled();
    await expect(canvas.getByText(/category will stay archived/)).toBeVisible();
  },
};
