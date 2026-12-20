import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type {} from '../src/lib/perf';

test.describe('performance lab', () => {
  test('switches between SVG, Canvas and Canvas + Worker', async ({ page }) => {
    await page.goto('/lab');
    await expect(page.getByTestId('lab-status')).toContainText('ready', { timeout: 60_000 });
    await expect(page.getByTestId('treemap')).toHaveAttribute('data-snapshot', '1');
    await page.getByRole('radio', { name: /^SVG/ }).check({ force: true });
    await expect(page.getByTestId('lab-svg')).toBeVisible({ timeout: 60_000 });
    await page.getByRole('radio', { name: /^Canvas Canvas 2D/ }).check({ force: true });
    await expect(page.getByTestId('treemap')).toBeVisible();
    await expect(page.getByTestId('lab-fps')).toContainText(/\d+ fps/);
    await expect(page.getByRole('link', { name: /Back to the casebook/ })).toHaveAttribute(
      'href',
      '/',
    );
  });
});

/**
 * @perf — run with `npx playwright test --project=perf`.
 * Runs the lab benchmark (SVG vs Canvas vs Canvas + Worker) and writes
 * test-results/lab-<dataset>.json for the README table.
 */
test('renderer comparison @perf', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/lab');
  await expect(page.getByTestId('lab-status')).toContainText('ready', { timeout: 120_000 });
  // PZ_CPU_THROTTLE=4 emulates a CPU four times slower (Chrome DevTools "4× slowdown").
  const throttle = Number(process.env.PZ_CPU_THROTTLE ?? 1);
  if (throttle > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  const results = await page.evaluate(async () => {
    if (!window.__pzLab) throw new Error('lab harness missing');
    return window.__pzLab.runAll();
  });
  const dataset = process.env.PZ_DATASET ?? '100k';
  const name = throttle > 1 ? `${dataset}-cpu${String(throttle)}x` : dataset;
  mkdirSync('test-results', { recursive: true });
  writeFileSync(
    `test-results/lab-${name}.json`,
    JSON.stringify({ dataset, throttle, results }, null, 2),
  );
  console.log(JSON.stringify(results));
  expect(results).toHaveLength(3);
});
