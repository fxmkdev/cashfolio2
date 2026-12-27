import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@mantine/core";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { accountOptions } from "@/components/testing/storybook-fixtures";
import {
  assetAccount,
  statementImportCsvFormat,
} from "../-ledger/page-view.story-fixtures";
import { parseStatementImportCsv } from "./parser";
import { matchStatementImportDrafts } from "./draft/matching";
import { useStatementImportReviewState } from "./page-review-state";
import { StatementReviewGrid } from "./review-grid";

const existingBookings = [
  {
    id: "earlier",
    transactionId: "opening",
    date: "2026-01-01",
    amount: "100",
    description: "Opening",
  },
  {
    id: "existing",
    transactionId: "lunch",
    date: "2026-01-15",
    amount: "-12",
    description: "Lunch",
  },
  {
    id: "manual",
    transactionId: "other",
    date: "2026-01-15",
    amount: "5",
    description: "Manual",
  },
];

function Review() {
  const [drafts, setDrafts] = useState(() => {
    const result = parseStatementImportCsv({
      currentAccount: assetAccount,
      format: statementImportCsvFormat,
      text: [
        "Date;Amount;Original;Currency;Rate;Text",
        "2026-01-16;-25;;;;Balance carried forward",
        "2026-01-15;-12;;;;Lunch",
        "2026-01-15;-3;;;;Coffee",
      ].join("\n"),
    });
    return matchStatementImportDrafts(result.drafts, existingBookings).map(
      (draft, index) => (index === 2 ? { ...draft, ignored: true } : draft),
    );
  });
  const state = useStatementImportReviewState({
    account: assetAccount,
    accountOptions,
    accountBookStartDate: new Date("2026-01-01T00:00:00Z"),
    existingBookings,
    drafts,
    setDrafts,
    isSubmitting: false,
    isEditSubmitting: false,
    onEditDraft: fn(),
  });
  return (
    <Stack h={420}>
      <StatementReviewGrid state={state} onCellEditorDirtyChange={fn()} />
    </Stack>
  );
}

const meta = {
  title: "Screens/Statement Import/Review",
  component: Review,
  parameters: { layout: "fullscreen", controls: { disable: true } },
} satisfies Meta<typeof Review>;
export default meta;
type Story = StoryObj<typeof meta>;
export const GermanReview: Story = {
  globals: { language: "de", locale: "en-CH" },
  parameters: {
    docs: {
      description: {
        story:
          "German review with Swiss English amounts. Only the generated balance label changes language.",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("0 von 3 bereit, 2 ignoriert"),
    ).toBeVisible();
    for (const label of [
      "Bereits vorhanden",
      "Ignoriert",
      "Bearbeitung nötig",
      "Nur im Konto",
      "Saldovortrag",
      "Balance carried forward",
    ]) {
      await expect(await canvas.findByText(label)).toBeVisible();
    }
    await expect(
      canvas.getAllByRole("button", {
        name: "Importierte Transaktion bearbeiten",
      }),
    ).toHaveLength(3);
  },
};

export const SelectionAfterEditing: Story = {
  ...GermanReview,
  name: "Selection After Editing Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const description = await within(canvasElement).findByText(
      "Balance carried forward",
    );
    const row = description.closest<HTMLElement>(".ag-row")!;
    const account = row.querySelector<HTMLElement>(
      '[col-id="counterAccountId"]',
    )!;
    const checkbox = within(row).getByRole("checkbox");
    await waitFor(() => expect(checkbox).toBeChecked());
    await userEvent.click(account);
    await waitFor(() => expect(account).toHaveClass("ag-cell-inline-editing"));
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(account).not.toHaveClass("ag-cell-inline-editing"),
    );
    account.focus();
    await userEvent.keyboard(" ");
    await waitFor(() => expect(checkbox).not.toBeChecked());
  },
};
