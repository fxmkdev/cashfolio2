import { expect, type Locator, type Page } from "@playwright/test";

// Group ancestors can move into sticky containers when a descendant is scrolled
// into view. They remain actionable data rows, unlike pinned summary rows.
const dataRowContainers =
  ":is(.ag-grid-scrolling-container, .ag-grid-sticky-top-rows-container, .ag-grid-sticky-bottom-rows-container)";

export function agGridRowByText(page: Page, text: string): Locator {
  return page
    .locator(`${dataRowContainers} > .ag-row:not(.ag-full-width-row)`)
    .filter({ hasText: text })
    .first();
}

export function agGridCellByColId(row: Locator, colId: string): Locator {
  return row.locator(`.ag-cell[col-id="${colId}"]`).first();
}

export function agGridPinnedBottomRow(page: Page): Locator {
  return page.locator(".ag-grid-pinned-bottom-rows .ag-row-pinned").first();
}

export async function scrollGridToRight(root: Page | Locator) {
  await root
    .locator(".ag-grid-viewport")
    .first()
    .evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
}

export async function expandArchivedGroups(page: Page) {
  const expanders = page.locator(
    '[row-id^="__archived__:"] .ag-group-contracted:visible',
  );
  while (await expanders.count()) {
    await expanders.first().click();
  }
}

export async function revealRowActions(row: Locator) {
  const viewport = row.page().locator(".ag-grid-viewport").first();
  await viewport.evaluate((element) => {
    element.scrollLeft = 0;
  });
  const rowId = await row.getAttribute("row-id");
  if (rowId == null) throw new Error("The grid row has no stable ID.");
  // Reparenting can retain a fading copy with the same ID during row animation.
  const stableRow = row
    .page()
    .locator(
      `${dataRowContainers} > .ag-row:not(.ag-opacity-zero)[row-id=${JSON.stringify(rowId)}]`,
    );
  await stableRow.hover();
  // Virtualised action columns are only mounted after scrolling into view.
  await stableRow.evaluate((element) => {
    const viewport = element
      .closest(".ag-root-wrapper")
      ?.querySelector(".ag-grid-viewport");
    if (viewport) viewport.scrollLeft = viewport.scrollWidth;
  });
  return stableRow;
}

export async function clickRowAction(
  row: Locator,
  actionLabel: "Edit" | "Copy" | "Rebook" | "Delete" | "Archive" | "Unarchive",
) {
  await (await getRowAction(row, actionLabel)).click();
  await row
    .page()
    .locator(".ag-grid-viewport")
    .first()
    .evaluate((element) => {
      element.scrollLeft = 0;
    });
}

/** Supports both a direct primary action and an item in a row's overflow menu. */
export async function getRowAction(row: Locator, actionLabel: string) {
  // An inspected disabled item may leave a menu covering a different row.
  if (
    !(await row.locator("[data-row-actions-open]").count()) &&
    (await row.page().getByRole("menu").count())
  ) {
    await row.page().keyboard.press("Escape");
    await expect(row.page().getByRole("menu")).toHaveCount(0);
  }
  const stableRow = await revealRowActions(row);
  const direct = stableRow.getByRole("button", {
    name: actionLabel,
    exact: true,
  });
  const escapedLabel = actionLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const namedDirect = stableRow.getByRole("button", {
    name: new RegExp(`^${escapedLabel} `),
  });
  const trigger = stableRow.getByRole("button", { name: /^More Actions for / });
  // Scrolling can mount the entire actions cell after the first locator query.
  await expect(direct.or(namedDirect).or(trigger).first()).toBeVisible();
  if (await direct.count()) return direct;
  if (await namedDirect.count()) return namedDirect;
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
  const menu = row.page().getByRole("menu");
  await expect(menu).toHaveCount(1);
  await expect(menu).toBeVisible();
  return menu.getByRole("menuitem", { name: actionLabel, exact: true });
}

export async function clickPinnedRowAction(args: {
  row: Locator;
  actionLabel: string;
}) {
  await (await getRowAction(args.row, args.actionLabel)).click();
}

export async function clickGridRowSelectionCheckbox(row: Locator) {
  const checkbox = row.locator(".ag-selection-checkbox").first();
  await expect(checkbox).toBeVisible();
  await checkbox.click();
}

export async function setGridCellValue(
  root: Page | Locator,
  rowIndex: number,
  colId: string,
  value: string,
) {
  const cell = root
    .locator(
      `.ag-grid-scrolling-container > .ag-row[row-index="${rowIndex}"] [col-id="${colId}"]`,
    )
    .first();

  await expect(cell).toBeVisible();
  await cell.click({ force: true });

  let editorInput = root
    .locator(".ag-cell-inline-editing input:not([type='hidden'])")
    .first();

  if (!(await editorInput.isVisible())) {
    await cell.press("Enter");
    editorInput = root
      .locator(".ag-cell-inline-editing input:not([type='hidden'])")
      .first();
  }

  await expect(editorInput).toBeVisible();
  await editorInput.fill(value);
  const page = "keyboard" in root ? root : root.page();
  await page.keyboard.press("Enter");
}

function accountOptionNameRegex(name: string): RegExp {
  return new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

function accountLeafOption(page: Page, name: string): Locator {
  return page
    .getByRole("option", {
      name: accountOptionNameRegex(name),
    })
    .filter({ hasNot: page.getByRole("button") })
    .first();
}

async function searchFocusedAccountTree(page: Page, name: string) {
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type(name);
}

export async function selectAccountTreeLeaf(page: Page, name: string) {
  await searchFocusedAccountTree(page, name);
  const option = accountLeafOption(page, name);
  await expect(option).toBeVisible();
  await option.click();
}

export async function setGridAccountTreeCellValue(args: {
  root: Page | Locator;
  rowIndex: number;
  colId: string;
  accountName: string;
}) {
  const cell = args.root
    .locator(
      `.ag-grid-scrolling-container > .ag-row[row-index="${args.rowIndex}"] [col-id="${args.colId}"]`,
    )
    .first();

  await expect(cell).toBeVisible();
  await cell.click({ force: true });

  let editorInput = args.root
    .locator(".ag-cell-inline-editing input:not([type='hidden'])")
    .first();
  if (!(await editorInput.isVisible())) {
    await cell.press("Enter");
    editorInput = args.root
      .locator(".ag-cell-inline-editing input:not([type='hidden'])")
      .first();
  }

  await expect(editorInput).toBeVisible();
  await editorInput.fill(args.accountName);

  const page = "keyboard" in args.root ? args.root : args.root.page();
  const option = accountLeafOption(page, args.accountName);
  await expect(option).toBeVisible({ timeout: 3000 });
  await option.click();
  await page.keyboard.press("Enter");
}
