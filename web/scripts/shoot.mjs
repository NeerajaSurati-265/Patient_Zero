// Usage: node scripts/shoot.mjs <outDir> [baseUrl]
// Takes the design-review screenshots at 1440x900 in both themes and prints console errors.
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? '../docs/screenshots';
const base = process.argv[3] ?? 'http://localhost:5173';

const states = [
  { name: 'day1', url: '/?day=1', tab: null },
  { name: 'mid-attack', url: '/?day=22', tab: null },
  { name: 'patient-zero', url: '/?day=24', tab: 'Patient zero' },
  { name: 'restore', url: '/?day=30', tab: 'Restore' },
  { name: 'diff', url: '/?day=30', tab: 'Diff' },
  { name: 'blast-radius', url: '/?day=23', tab: null, view: 'Blast radius' },
];

const browser = await chromium.launch();
const errors = [];
for (const theme of ['light', 'dark']) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      errors.push(`[${theme}] ${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${theme}] pageerror: ${e.message}`));
  for (const s of states) {
    await page.goto(`${base}${s.url}&theme=${theme}&motion=off`);
    await page.waitForSelector(`[data-testid="treemap"][data-snapshot]:not([data-snapshot=""])`, {
      timeout: 30000,
    });
    if (s.view) {
      await page.getByRole('radio', { name: s.view }).click();
      await page.waitForTimeout(300);
    }
    if (s.tab) {
      await page.getByRole('tab', { name: s.tab }).click();
      await page.waitForTimeout(900);
    }
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${out}/${s.name}-${theme}.png` });
  }
  await page.goto(`${base}/lab?theme=${theme}&motion=off`);
  await page.getByTestId('lab-status').filter({ hasText: 'ready' }).waitFor({ timeout: 60000 });
  await page.waitForSelector(`[data-testid="treemap"][data-snapshot="1"]`, { timeout: 30000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/lab-${theme}.png` });
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
