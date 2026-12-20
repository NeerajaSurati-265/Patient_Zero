import { defineConfig, devices } from '@playwright/test';

const API_PORT = Number(process.env.PZ_API_PORT ?? 8000);
const WEB_PORT = Number(process.env.PZ_WEB_PORT ?? 5173);

/**
 * E2E against the real API + Vite dev server. If ./dev.sh is already running,
 * the servers are reused; otherwise Playwright starts them.
 */
export default defineConfig({
  testDir: './e2e',
  testIgnore: /static\.spec\.ts/, // run with `npm run test:static` against the static build
  timeout: 60_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' },
  },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${String(WEB_PORT)}`,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      grepInvert: /@perf/,
    },
    {
      name: 'perf',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      grep: /@perf/,
    },
  ],
  webServer: [
    {
      command: `cd .. && env -u PYTHONPATH PZ_DB=\${PZ_DB:-data/patient_zero.db} .venv/bin/uvicorn api.main:app --port ${String(API_PORT)}`,
      url: `http://127.0.0.1:${String(API_PORT)}/ready`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command:
        process.env.PZ_WEB_MODE === 'preview'
          ? `npx vite preview --port ${String(WEB_PORT)} --strictPort`
          : `npx vite --port ${String(WEB_PORT)} --strictPort`,
      url: `http://localhost:${String(WEB_PORT)}`,
      reuseExistingServer: true,
      timeout: 120_000,
      env: { PZ_API_URL: `http://127.0.0.1:${String(API_PORT)}` },
    },
  ],
});
