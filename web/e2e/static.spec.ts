import { expect, test } from '@playwright/test';
import { openCase, waitForFrame } from './helpers';

test('static demo build runs the story without an API', async ({ page }) => {
  const apiCalls: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/graphql')) apiCalls.push(r.url());
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });

  await openCase(page, 1);
  await expect(page.getByTestId('verdict')).toContainText('No encryption detected');
  await page.getByTestId('timeline-slider').focus();
  await page.keyboard.press('End');
  await waitForFrame(page, 30);
  await expect(page.getByTestId('verdict')).toContainText('Active outbreak');

  await page.getByRole('tab', { name: 'Patient zero' }).click();
  await expect(page.getByTestId('pz-actor')).toHaveText('dana.k');
  await page.getByRole('tab', { name: 'Restore' }).click();
  await expect(page.getByTestId('restore-select')).toHaveValue('18');
  await page.getByRole('tab', { name: 'Diff' }).click();
  await expect(page.getByTestId('diff-loaded')).toContainText('100 of');

  expect(apiCalls).toEqual([]);
  expect(errors).toEqual([]);
});
