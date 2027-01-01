import { expect, userEvent, within } from "storybook/test";

export async function monthlyHistory(canvas: ReturnType<typeof within>) {
  return within(await canvas.findByRole("region", { name: "Monthly History" }));
}

export async function selectGroceries(
  history: ReturnType<typeof within>,
  label = "Metric",
) {
  const selector = history.getByRole("textbox", { name: label });
  await userEvent.click(selector);
  await userEvent.clear(selector);
  await userEvent.type(selector, "Groceries");
  const option = await history.findByRole("option", { name: "Groceries" });
  // A category used only before the report must stay out of the picker.
  await expect(
    history.queryByRole("option", { name: "Old Groceries" }),
  ).toBeNull();
  await userEvent.click(option);
  return selector;
}
