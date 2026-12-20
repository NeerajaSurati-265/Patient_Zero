import { expect, test } from '@playwright/test';
import { infectedInHeader, openCase, sliderValue, waitForFrame } from './helpers';

test.describe('demo story', () => {
  test('day 1 is calm and healthy', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await openCase(page, 1);
    await expect(page.getByTestId('verdict')).toContainText('No encryption detected');
    expect(await infectedInHeader(page)).toBe(0);
    await expect(page.getByTestId('current-day')).toHaveText('Day 1');
    expect(errors).toEqual([]);
  });

  test('scrubbing from day 1 to day 30 raises the infected count', async ({ page }) => {
    await openCase(page, 1);
    const slider = page.getByTestId('timeline-slider');
    await slider.focus();
    const seen: number[] = [await infectedInHeader(page)];
    for (let day = 2; day <= 30; day += 1) {
      await page.keyboard.press('ArrowRight');
      if (day % 4 === 2 || day === 30) {
        await waitForFrame(page, day);
        seen.push(await infectedInHeader(page));
      }
    }
    expect(await sliderValue(page)).toBe(30);
    expect(seen[0]).toBe(0);
    expect(seen[seen.length - 1]).toBeGreaterThan(1000);
    for (let i = 1; i < seen.length; i += 1)
      expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1] ?? 0);
    await expect(page.getByTestId('verdict')).toContainText('Active outbreak');
  });

  test('dragging the timeline jumps snapshots', async ({ page }) => {
    await openCase(page, 1);
    const box = await page.getByTestId('timeline-slider').boundingBox();
    if (!box) throw new Error('no slider');
    await page.mouse.move(box.x + 5, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    const day = await sliderValue(page);
    expect(day).toBeGreaterThan(20);
    await waitForFrame(page, day);
    expect(await infectedInHeader(page)).toBeGreaterThan(0);
  });

  test('hovering the treemap shows a tooltip with the file path', async ({ page }) => {
    await openCase(page, 22);
    const box = await page.getByTestId('treemap').boundingBox();
    if (!box) throw new Error('no treemap');
    const tooltip = page.getByTestId('treemap-tooltip');
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.6);
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('/');
    await page.mouse.move(box.x + box.width + 40, box.y - 40);
    await expect(tooltip).toBeHidden();
  });

  test('patient zero panel names the file, actor, time and process', async ({ page }) => {
    await openCase(page, 24);
    await page.getByRole('tab', { name: 'Patient zero' }).click();
    await expect(page.getByTestId('pz-file')).toHaveText(/\.locked$/);
    await expect(page.getByTestId('pz-actor')).toHaveText('dana.k');
    await expect(page.getByTestId('pz-process')).toContainText('cryptor.dll');
    await expect(page.getByTestId('pz-time')).toContainText('04:12');
    await expect(page.getByTestId('pz-annotation')).toBeVisible();
    const steps = page.getByTestId('spread-chain').getByRole('listitem');
    expect(await steps.count()).toBeGreaterThanOrEqual(10);
  });

  test('locate zooms the treemap to patient zero', async ({ page }) => {
    await openCase(page, 24);
    await page.getByRole('tab', { name: 'Patient zero' }).click();
    await page.getByTestId('pz-locate').click();
    const crumbs = page.getByRole('navigation', { name: 'Zoom level' }).getByRole('button');
    await expect(crumbs).not.toHaveCount(1);
    await expect(crumbs.first()).toHaveText('all shares');
    await expect(page.getByRole('navigation', { name: 'Zoom level' })).toContainText('finance');
    const deep = await crumbs.count();
    await page.getByTestId('treemap').focus();
    await page.keyboard.press('Escape');
    await expect(crumbs).toHaveCount(deep - 1);
  });

  test('replay rewinds to the last clean snapshot and animates the spread', async ({ page }) => {
    await openCase(page, 30);
    await page.getByRole('tab', { name: 'Patient zero' }).click();
    await page.getByTestId('pz-replay').click();
    await expect(page.getByTestId('replay-bar')).toBeVisible();
    await expect(page.getByTestId('current-day')).toHaveText('Day 18');
    await page.getByRole('button', { name: '2×' }).click();
    await expect(page.getByTestId('current-day')).toHaveText('Day 21', { timeout: 15_000 });
    await page.getByRole('button', { name: 'Stop replay' }).click();
    await expect(page.getByTestId('replay-bar')).toBeHidden();
  });

  test('restore recommends the last clean snapshot (attack day − 1)', async ({ page }) => {
    await openCase(page, 30);
    await page.getByRole('tab', { name: 'Restore' }).click();
    await expect(page.getByTestId('restore-select')).toHaveValue('18');
    await expect(page.getByText('Recommended: Day 18')).toBeVisible();
    const reasons = page.getByTestId('restore-reasoning').getByRole('listitem');
    expect(await reasons.count()).toBeGreaterThanOrEqual(3);
    await expect(reasons.first()).toContainText('last snapshot with no encrypted files');
    await expect(page.getByTestId('restore-remaining')).toHaveText('0');
    await page.getByTestId('restore-select').selectOption('22');
    await expect(page.getByTestId('restore-warning')).toBeVisible();
  });

  test('diff compares two snapshots with cursor pagination', async ({ page }) => {
    await openCase(page, 30);
    await page.getByRole('tab', { name: 'Diff' }).click();
    await expect(page.getByTestId('diff-bar')).toBeVisible();
    const list = page.getByTestId('diff-list');
    await expect(list.getByRole('listitem').first()).toBeVisible();
    await expect(page.getByTestId('diff-loaded')).toContainText('100 of');
    await list.locator('> div').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.getByTestId('diff-loaded')).toContainText('200 of');
    await page.getByTestId('diff-filter-added').click();
    await expect(list.getByRole('listitem').first()).toContainText('added');
    await page.getByTestId('diff-from').selectOption('5');
    await page.getByTestId('diff-to').selectOption('6');
    await expect(page.getByTestId('diff-filter-encrypted')).toContainText('0');
  });
});
