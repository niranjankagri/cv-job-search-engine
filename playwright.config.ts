import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run against the production build (vite preview), with the job boards answered from
// tests/fixtures/api (see e2e/support/app-fixture.ts), so they need no internet and give the same scores every run.
export default defineConfig({
  testDir: 'e2e/specs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:5180',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // The main paths once more in the other browser engines.
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, grep: /@browsers/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, grep: /@browsers/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
  webServer: {
    command: 'npm run build && npm run build:server && npm run preview',
    url: 'http://localhost:5180',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
