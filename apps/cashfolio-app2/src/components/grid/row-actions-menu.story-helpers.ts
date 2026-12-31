import { expect, userEvent, waitFor, within } from "storybook/test";

export function expectCenteredRowActionsTrigger(trigger: HTMLElement) {
  const cell = trigger.closest(".ag-cell");
  if (!cell) throw new Error("Missing actions cell");
  const { left, top, width, height } = cell.getBoundingClientRect();
  const button = trigger.getBoundingClientRect();
  const dx = button.left + button.width / 2 - (left + width / 2);
  const dy = button.top + button.height / 2 - (top + height / 2);
  expect(Math.abs(dx)).toBeLessThanOrEqual(1);
  expect(Math.abs(dy)).toBeLessThanOrEqual(1);
}

export async function openRowActionsMenu(row: HTMLElement) {
  const body = within(row.ownerDocument.body);
  if (body.queryByRole("menu")) {
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(body.queryByRole("menu")).not.toBeInTheDocument(),
    );
  }
  await userEvent.hover(row);
  const trigger = within(row).getByRole("button", {
    name: /^More Actions for /,
  });
  trigger.scrollIntoView({ block: "nearest", inline: "nearest" });
  await userEvent.click(trigger);
  const menu = await body.findByRole("menu");
  await waitFor(() => expect(menu).toBeVisible());
  return within(menu);
}
