import { writeFileSync, mkdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type {} from '../src/lib/perf';
import { waitForFrame } from './helpers';

/**
 * @perf — run with `npx playwright test --project=perf`.
 * Opens ?perf=1, runs the 5 s scripted scrub and writes the numbers to
 * test-results/perf-<dataset>.json for the README table.
 */
test('scripted scrub stays within the frame budget @perf', async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto('/?day=1&motion=off&perf=1');
  const firstFrameMs = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const check = () => {
          const el = document.querySelector('[data-testid=treemap][data-snapshot="1"]');
          if (el) resolve(performance.now());
          else requestAnimationFrame(check);
        };
        check();
      }),
  );
  await waitForFrame(page, 1);
  await expect(page.getByTestId('perf-overlay')).toBeVisible();
  await page.mouse.move(400, 400);
  const result = await page.evaluate(async () => {
    const perf = window.__pzPerf;
    if (!perf?.scrub) throw new Error('perf harness missing');
    const scrub = await perf.scrub(5000);
    // hit-test timing: move over the canvas a few hundred times
    return { scrub, summary: perf.summary() };
  });
  const canvas = page.getByTestId('treemap');
  const box = await canvas.boundingBox();
  if (box) {
    for (let i = 0; i < 200; i += 1) {
      await page.mouse.move(box.x + ((i * 37) % box.width), box.y + ((i * 53) % box.height));
    }
  }
  const summary = await page.evaluate(() => window.__pzPerf?.summary());
  const dataset = process.env.PZ_DATASET ?? '100k';
  mkdirSync('test-results', { recursive: true });
  writeFileSync(
    `test-results/perf-${dataset}.json`,
    JSON.stringify({ dataset, firstFrameMs, scrub: result.scrub, summary }, null, 2),
  );
  console.log(JSON.stringify({ dataset, firstFrameMs, scrub: result.scrub }));
  expect(result.scrub.frames).toBeGreaterThan(50);
  expect(result.scrub.longTasks).toBe(0);
});
