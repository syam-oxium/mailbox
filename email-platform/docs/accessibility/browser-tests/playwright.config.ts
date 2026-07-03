import { defineConfig, devices } from '@playwright/test';

/**
 * Browser/AT test config (Doc-2 UI-A11Y-101/102/103, UI-RWD-004). Runs in the CI browser lane with
 * Playwright + browsers installed; kept outside the pnpm workspace so the headless unit `verify`
 * gate does not require Playwright to be installed.
 */
export default defineConfig({
  testDir: '.',
  timeout: 30_000,
  use: { baseURL: process.env.WEBMAIL_URL ?? 'http://localhost:3000' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-safari', use: { ...devices['iPhone 14'] } },
  ],
});
