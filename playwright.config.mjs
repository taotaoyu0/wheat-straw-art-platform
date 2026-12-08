import { defineConfig, devices } from '@playwright/test';

// Browser-level flows for the demo: every spec boots the real Express server (port 3100) and drives
// it the way a visitor would — switching languages, quoting, tracking a parcel and talking to the
// AI advisor. Set PW_CHANNEL=chrome to run against the locally installed Chrome instead of the
// bundled Chromium.
export default defineConfig({
  testDir: './test/e2e',
  timeout: 30000,
  expect: { timeout: 8000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
    : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    channel: process.env.PW_CHANNEL || undefined,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node server.js',
    url: 'http://127.0.0.1:3100/api/health',
    env: { PORT: '3100' },
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});