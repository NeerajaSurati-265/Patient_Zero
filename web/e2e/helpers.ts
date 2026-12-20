import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Open the casebook on a given day with animations off, and wait for the treemap frame. */
export async function openCase(page: Page, day = 1, extra = ''): Promise<void> {
  await page.goto(`/?day=${String(day)}&motion=off${extra}`);
  await waitForFrame(page, day);
}

export async function waitForFrame(page: Page, day: number): Promise<void> {
  await expect(page.getByTestId('treemap')).toHaveAttribute('data-snapshot', String(day), {
    timeout: 30_000,
  });
}

export async function infectedInHeader(page: Page): Promise<number> {
  const text = (await page.getByTestId('header-infected').textContent()) ?? '0';
  return Number(text.replace(/[^0-9]/g, ''));
}

export async function sliderValue(page: Page): Promise<number> {
  return Number(await page.getByTestId('timeline-slider').getAttribute('aria-valuenow'));
}
