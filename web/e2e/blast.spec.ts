import { expect, test } from '@playwright/test';
import { openCase } from './helpers';

test.describe('blast radius', () => {
  test('switches from the map to the blast radius and follows the timeline', async ({ page }) => {
    await openCase(page, 22);
    await page.getByRole('radio', { name: 'Blast radius' }).click();
    const blast = page.getByTestId('blast-radius');
    await expect(blast).toBeVisible();
    await expect(
      blast.getByRole('img', { name: /Blast radius centred on patient zero/ }),
    ).toBeVisible();
    // Screen-reader table lists every department, finance first (patient zero's department).
    const rows = blast.locator('table tbody tr th');
    await expect(rows).toHaveCount(8);
    await expect(rows.first()).toHaveText('/finance');
    await expect(page.getByRole('radio', { name: 'Entropy' })).toBeDisabled();
    await expect(blast).toContainText('Faded rings are after Day 22');

    await page.getByTestId('timeline-slider').focus();
    await page.keyboard.press('Home');
    await expect(blast).toContainText('no encryption yet');

    await page.getByRole('radio', { name: 'Map' }).click();
    await expect(blast).toBeHidden();
  });
});
