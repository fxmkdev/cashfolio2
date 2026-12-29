import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@mantine/core";
import { useMemo, useState } from "react";
import type { ColDef } from "ag-grid-enterprise";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Unit } from "@/.prisma-client/enums";
import { DataGrid } from "@/components/grid/data-grid";
import { OPENING_BALANCES_MANAGEMENT_MESSAGE } from "@/shared/accounts/opening-balances";
import {
  LedgerActionsCell,
  type LedgerActionsCellProps,
  useLedgerActionsColumn,
} from "./actions-cell";
import type { LedgerRow } from "./page-types";

const row: LedgerRow = {
  id: "booking",
  transactionId: "transaction",
  description: "Coffee",
  date: "2026-01-10",
  counterpartyAccounts: [],
  bookingValue: -5,
  unit: Unit.CURRENCY,
  currency: "CHF",
  cryptocurrency: null,
  symbol: null,
  tradeCurrency: null,
  debit: null,
  credit: 5,
  referenceDebit: null,
  referenceCredit: 5,
  balance: 100,
  isOpeningBalancesTransaction: false,
  isVirtualCarryOver: false,
};

function ActionsGrid(args: LedgerActionsCellProps) {
  const actionsColumn = useLedgerActionsColumn(args);
  const columns = useMemo<ColDef<LedgerRow>[]>(
    () => [
      { field: "description", initialWidth: 600 },
      { ...actionsColumn, pinned: "right" },
    ],
    [actionsColumn],
  );
  const rows = useMemo(
    () => [
      args.row,
      {
        ...args.row,
        id: "opening",
        description: "Opening Balances",
        isOpeningBalancesTransaction: true,
      },
      {
        ...args.row,
        id: "carry",
        description: "Carry Over",
        isVirtualCarryOver: true,
      },
    ],
    [args.row],
  );
  return (
    <Box h={260} w={500}>
      <DataGrid
        rowData={rows}
        getRowId={({ data }) => data.id}
        rowSelection={{
          mode: "singleRow",
          checkboxes: false,
          enableClickSelection: true,
        }}
        columnDefs={columns}
      />
    </Box>
  );
}

const meta = {
  title: "Screens/Ledger/Actions Cell",
  parameters: { layout: "fullscreen", controls: { disable: true } },
  component: LedgerActionsCell,
  args: {
    row,
    onEditClick: fn(),
    onCopyClick: fn(),
    onRebookClick: fn(),
    onDeleteClick: fn(),
  },
  render: (args) => <ActionsGrid {...args} />,
} satisfies Meta<typeof LedgerActionsCell>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: "Default",
  tags: ["!regression"],
  play: undefined,
};

function EditCounter(args: LedgerActionsCellProps) {
  const [count, setCount] = useState(0);
  return (
    <>
      <ActionsGrid {...args} onEditClick={() => setCount(count + 1)} />
      <output>Edits: {count}</output>
    </>
  );
}

export const CurrentEditHandler: Story = {
  name: "Current Edit Handler Interaction Test",
  tags: ["regression", "!autodocs"],
  render: (args) => <EditCounter {...args} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = await canvas.findByRole("button", {
      name: "More Actions for Coffee",
    });
    const gridRow = menu.closest<HTMLElement>(".ag-row")!;
    await userEvent.hover(gridRow);
    const edit = within(gridRow).getByRole("button", { name: "Edit" });
    await userEvent.click(edit);
    await canvas.findByText("Edits: 1");
    await userEvent.click(edit);
    await canvas.findByText("Edits: 2");
  },
};

export const Actions: Story = {
  ...Default,
  name: "Actions Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = await canvas.findByRole("button", {
      name: "More Actions for Coffee",
    });
    const cell = trigger.closest<HTMLElement>(".ag-cell")!;
    const gridRow = trigger.closest<HTMLElement>(".ag-row")!;
    await userEvent.hover(gridRow);
    const cellBounds = cell.getBoundingClientRect();
    await expect(cellBounds.width).toBe(88);
    for (const button of within(gridRow).getAllByRole("button")) {
      const bounds = button.getBoundingClientRect();
      await expect(bounds.width).toBe(22);
      await expect(bounds.left).toBeGreaterThanOrEqual(cellBounds.left);
      await expect(bounds.right).toBeLessThanOrEqual(cellBounds.right);
    }
    await userEvent.click(
      within(gridRow).getByRole("button", { name: "Edit" }),
    );
    await expect(args.onEditClick).toHaveBeenCalledWith("transaction");
    for (const name of ["Copy", "Rebook", "Delete"]) {
      await userEvent.click(trigger);
      await expect(
        body.queryByRole("menuitem", { name: "Edit" }),
      ).not.toBeInTheDocument();
      const item = await body.findByRole("menuitem", { name });
      await expect(canvasElement.contains(item)).toBe(false);
      await userEvent.unhover(gridRow);
      await waitFor(() => expect(getComputedStyle(cell).opacity).toBe("1"));
      const bounds = item.closest("[role=menu]")!.getBoundingClientRect();
      await expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
      await expect(bounds.left).toBeGreaterThanOrEqual(0);
      await userEvent.click(item);
    }
    await expect(args.onCopyClick).toHaveBeenCalledWith("transaction");
    await expect(args.onRebookClick).toHaveBeenCalledWith({
      bookingId: "booking",
      transactionId: "transaction",
      bookingValue: -5,
      bookingUnit: {
        unit: Unit.CURRENCY,
        currency: "CHF",
        cryptocurrency: null,
        symbol: null,
        tradeCurrency: null,
      },
    });
    await expect(args.onDeleteClick).toHaveBeenCalledWith(
      "transaction",
      "Coffee",
    );
    await expect(gridRow).not.toHaveAttribute("aria-selected", "true");
    const carry = canvasElement.querySelector('.ag-row[row-id="carry"]')!;
    await expect(
      within(carry as HTMLElement).queryByRole("button"),
    ).not.toBeInTheDocument();
  },
};

export const KeyboardAndReveal: Story = {
  ...Default,
  name: "Keyboard And Reveal Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = await canvas.findByRole("button", {
      name: "More Actions for Coffee",
    });
    const cell = trigger.closest<HTMLElement>(".ag-cell")!;
    const gridRow = trigger.closest<HTMLElement>(".ag-row")!;
    await userEvent.unhover(gridRow);
    await waitFor(() => expect(getComputedStyle(cell).opacity).toBe("0"));
    const description = gridRow.querySelector<HTMLElement>(
      '[col-id="description"]',
    )!;
    await userEvent.click(description);
    await userEvent.unhover(gridRow);
    await waitFor(() => expect(getComputedStyle(cell).opacity).toBe("1"));
    await userEvent.keyboard("{ArrowRight}{Tab}");
    await expect(
      within(gridRow).getByRole("button", { name: "Edit" }),
    ).toHaveFocus();
    await userEvent.keyboard("{Tab}");
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard(" ");
    await body.findByRole("menu");
    await userEvent.keyboard("{ArrowDown}");
    await expect(body.getByRole("menuitem", { name: "Copy" })).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect(body.getByRole("menuitem", { name: "Rebook" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(body.getByRole("menu")).toBeVisible());
  },
};

export const OpeningBalances: Story = {
  ...Default,
  name: "Opening Balances Interaction Test",
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const trigger = await canvas.findByRole("button", {
      name: "More Actions for Opening Balances",
    });
    const gridRow = trigger.closest<HTMLElement>(".ag-row")!;
    await userEvent.hover(gridRow);
    await expect(
      within(gridRow).getByRole("button", { name: "Edit" }),
    ).toBeDisabled();
    await userEvent.click(trigger);
    for (const name of ["Copy", "Rebook", "Delete"]) {
      const item = await body.findByRole("menuitem", { name });
      await expect(item).toHaveAttribute("aria-disabled", "true");
      await expect(item).toHaveAccessibleDescription(
        OPENING_BALANCES_MANAGEMENT_MESSAGE,
      );
    }
    await expect(args.onCopyClick).not.toHaveBeenCalled();
  },
};
