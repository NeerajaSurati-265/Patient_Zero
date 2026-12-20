import { expect, test } from '@playwright/test';
import { openCase } from './helpers';

for (const theme of ['light', 'dark'] as const) {
  test(`casebook mid-attack · ${theme}`, async ({ page }) => {
    await openCase(page, 22, `&theme=${theme}`);
    await page.waitForTimeout(400);
    await expect(page).toHaveScreenshot(`mid-attack-${theme}.png`, { fullPage: false });
  });

  test(`restore recommendation · ${theme}`, async ({ page }) => {
    await openCase(page, 30, `&theme=${theme}`);
    await page.getByRole('tab', { name: 'Restore' }).click();
    await expect(page.getByTestId('restore-reasoning')).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page).toHaveScreenshot(`restore-${theme}.png`);
  });
}
