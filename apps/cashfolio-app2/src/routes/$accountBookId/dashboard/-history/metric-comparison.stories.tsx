import type { StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { reportPageStoryMeta } from "../-page-view.story-meta";
import {
  monthlyHistory,
  selectGroceries,
  openMetricEditor,
} from "./card.story-helpers";
import { overview, loadHistory } from "./card.story-fixtures";

const meta = {
  ...reportPageStoryMeta,
  title: "Screens/Dashboard/Compare Metrics",
  args: {
    ...reportPageStoryMeta.args,
    overview,
    selectedPeriodValue: "2026",
    loadHistory,
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

export const IncomeAndExpenses: Story = {
  play: async ({ canvasElement }) => {
    const { history, editor } = await openMetricEditor(canvasElement);
    const apply = editor.getByRole("button", { name: "Apply" });
    await expect(apply).toBeDisabled();
    await userEvent.click(
      editor.getByRole("button", { name: "Income vs. Expenses" }),
    );
    await expect(editor.getByRole("textbox", { name: "Series 1" })).toHaveValue(
      "Income",
    );
    await userEvent.click(editor.getByRole("textbox", { name: "Series 3" }));
    await expect(editor.queryByRole("option", { name: "Assets" })).toBeNull();
    await userEvent.click(
      await editor.findByRole("option", { name: "Savings" }),
    );
    await userEvent.click(apply);
    await expect(
      await history.findByRole("button", { name: "Edit Comparison" }),
    ).toBeVisible();
    await expect(history.queryByRole("button", { name: "Lines" })).toBeNull();
    const picker = await history.findByRole("combobox", {
      name: "Explore Period",
    });
    await userEvent.selectOptions(picker, "2026-02");
    await expect(history.getByRole("status")).toHaveTextContent(
      /Income.*2,500.*Expenses.*2,800.*Savings.*300/,
    );
    await expect(
      history.queryByRole("button", { name: "Dashboard" }),
    ).toBeNull();
  },
};

export const Balances: Story = {
  play: async ({ canvasElement }) => {
    const { history, editor } = await openMetricEditor(canvasElement);
    await userEvent.click(
      editor.getByRole("button", { name: "Assets vs. Liabilities" }),
    );
    await userEvent.click(editor.getByRole("button", { name: "Apply" }));
    await expect(await history.findByText(/310,000/)).toBeVisible();
    await expect(history.getByText(/65,000/)).toBeVisible();
  },
};

export const CustomSeries: Story = {
  tags: ["regression", "!autodocs"],
  play: async ({ canvasElement }) => {
    const history = await monthlyHistory(within(canvasElement));
    await selectGroceries(history);
    const { editor } = await openMetricEditor(canvasElement);
    await expect(editor.getByRole("textbox", { name: "Series 1" })).toHaveValue(
      "Groceries",
    );
    await selectGroceries(editor, "Series 2");
    await expect(editor.getByRole("button", { name: "Apply" })).toBeDisabled();
    const second = editor.getByRole("textbox", { name: "Series 2" });
    await userEvent.click(second);
    await userEvent.clear(second);
    await userEvent.click(
      await editor.findByRole("option", { name: "Expenses" }),
    );
    await userEvent.click(editor.getByRole("button", { name: "Apply" }));
    await expect(await history.findByText(/600/)).toBeVisible();
    await userEvent.click(
      history.getByRole("button", { name: "Edit Comparison" }),
    );
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole("dialog", {
        name: "Edit Comparison",
      }),
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Savings vs. Gain/Loss" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect(history.getByText(/600/)).toBeVisible();
    await userEvent.click(
      history.getByRole("button", { name: "Stop Comparing" }),
    );
    await expect(
      await history.findByRole("textbox", { name: "Metric" }),
    ).toHaveValue("Groceries");
  },
};
