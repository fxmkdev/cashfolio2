import { expect, type Page } from "./fixtures";

export function historyAllRange(page: Page) {
  return page
    .locator(".ag-charts-range-buttons--buttons .ag-charts-toolbar__button")
    .filter({ hasText: /^All$/ });
}

// Use the chart's keyboard focus indicator to locate a real rendered datum,
// then double-click it with the mouse. This avoids fixed canvas coordinates.
export async function doubleClickHistoryPoint(
  page: Page,
  pointIndex: number,
  isBalancePoint = false,
) {
  await expect(page.locator(".ag-charts-wrapper canvas").first()).toBeVisible();
  const allRange = historyAllRange(page);
  await expect(allRange).toBeEnabled({ timeout: 60_000 });
  await allRange.click();
  await expect(allRange).toHaveClass(/ag-charts-toolbar__button--active/);
  await page.locator(".ag-charts-series-area").focus();
  await page.keyboard.press("Home");
  for (let index = 0; index < pointIndex; index++)
    await page.keyboard.press("ArrowRight");
  const focusedPoint = page
    .locator(
      ".ag-charts-focus-indicator > div, .ag-charts-focus-svg-inner-path",
    )
    .first();
  await expect(focusedPoint).toBeVisible();
  const box = await focusedPoint.boundingBox();
  expect(box).not.toBeNull();
  // A rolling-average marker can overlap the bar's midpoint. Click inside the
  // bar away from that overlay; balance points use their focus indicator center.
  await page.mouse.dblclick(
    box!.x + box!.width / 2,
    box!.y + box!.height * (isBalancePoint ? 0.5 : 0.8),
  );
}
