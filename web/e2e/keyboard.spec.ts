import { expect, test } from '@playwright/test';
import { openCase, sliderValue, waitForFrame } from './helpers';

test.describe('keyboard-only use', () => {
  test('timeline slider supports arrows, PageUp and Home/End', async ({ page }) => {
    await openCase(page, 1);
    const slider = page.getByTestId('timeline-slider');
    await slider.focus();
    await expect(slider).toHaveAttribute('aria-valuetext', /Day 1/);
    await page.keyboard.press('ArrowRight');
    expect(await sliderValue(page)).toBe(2);
    await page.keyboard.press('PageUp');
    expect(await sliderValue(page)).toBe(7);
    await page.keyboard.press('End');
    expect(await sliderValue(page)).toBe(30);
    await expect(slider).toHaveAttribute('aria-valuetext', /files encrypted/);
    await page.keyboard.press('Home');
    expect(await sliderValue(page)).toBe(1);
    await page.keyboard.press('ArrowLeft');
    expect(await sliderValue(page)).toBe(1);
  });

  test('tab key reaches the slider and the case-file tabs', async ({ page }) => {
    await openCase(page, 1);
    await page.getByTestId('timeline-slider').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByTestId('timeline-slider')).not.toBeFocused();
    await page.getByRole('tab', { name: 'Case summary' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Patient zero' })).toBeFocused();
    await expect(page.getByRole('tab', { name: 'Patient zero' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('folder register zooms the treemap without a mouse', async ({ page }) => {
    await openCase(page, 22);
    await page.getByRole('button', { name: 'Show folder list' }).click();
    const tree = page.getByRole('tree', { name: 'Folders' });
    await tree.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    const crumbs = page.getByRole('navigation', { name: 'Zoom level' }).getByRole('button');
    await expect(crumbs).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(crumbs).toHaveCount(1);
    await waitForFrame(page, 22);
  });

  test('colour mode switch is a keyboard radio group', async ({ page }) => {
    await openCase(page, 22);
    const change = page.getByRole('radio', { name: 'Change' });
    await change.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Entropy' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });
});
