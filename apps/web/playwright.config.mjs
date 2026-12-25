// Regresní testy v prohlížeči (docs/test-cases.md). Lokálně: PW_CHROME=/usr/bin/google-chrome npm run e2e -- --project=pocitac --project=android
import { defineConfig, devices } from '@playwright/test';
const port = Number(process.env.E2E_PORT || 4330);
const launchOptions = process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {};
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}`, locale: 'cs-CZ', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  // Druhý server má sestavení se zapnutým měřením (npm run e2e ho připraví do dist-e2e).
  webServer: [
    { command: 'node e2e/server.mjs', url: `http://localhost:${port}/cs/`, reuseExistingServer: false },
    { command: 'node e2e/server.mjs', url: `http://localhost:${port + 1}/cs/`, reuseExistingServer: false, env: { E2E_PORT: String(port + 1), E2E_DIST: new URL('./dist-e2e', import.meta.url).pathname } }
  ],
  projects: [
    { name: 'pocitac', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 }, launchOptions } },
    { name: 'android', use: { ...devices['Pixel 7'], colorScheme: 'dark', launchOptions } },
    { name: 'iphone', use: { ...devices['iPhone 15'], colorScheme: 'dark' } }
  ]
});
