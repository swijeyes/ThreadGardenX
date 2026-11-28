import { defineConfig, devices } from '@playwright/test';

// UI tests run against the Vite dev server with Tauri's `invoke` mocked
// (see e2e/mock-tauri.ts). Both engines the app ships on are covered:
// WebKit (macOS/Linux) and Chromium (WebView2 on Windows).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:1420', viewport: { width: 1280, height: 800 }, screenshot: 'only-on-failure' },
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:1420', reuseExistingServer: true, timeout: 60_000 },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
});
