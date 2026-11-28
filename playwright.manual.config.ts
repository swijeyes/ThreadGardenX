import { defineConfig, devices } from '@playwright/test';

// Captures the screenshots used in manuals/ (not part of `npm run e2e`).
export default defineConfig({
  testDir: 'e2e-manual',
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:1420', ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 },
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:1420', reuseExistingServer: true, timeout: 60_000 },
});
