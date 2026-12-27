import { defineConfig } from '@playwright/test';

// PORT lets two checkouts run their tests at the same time.
const port = Number(process.env.PORT) || 4178;

export default defineConfig({
  testDir: 'test',
  testMatch: '*.spec.js',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: { command: 'node serve.mjs', url: `http://127.0.0.1:${port}/`, env: { PORT: String(port) }, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
