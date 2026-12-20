import { defineConfig, devices } from '@playwright/test';

/** Smoke test for the static demo build (`npm run build:static`): no API is started. */
export default defineConfig({
  testDir: './e2e',
  testMatch: /static\.spec\.ts/,
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://localhost:4199',
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: 'npx vite preview --outDir dist-static --port 4199 --strictPort',
    url: 'http://localhost:4199',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
