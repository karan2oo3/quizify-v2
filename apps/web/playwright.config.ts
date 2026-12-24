import { defineConfig, devices } from '@playwright/test';

// Set E2E_BASE_URL to test a deployed build; otherwise the local dev stack is started.
const deployed = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  // The flows share one leaderboard, so run them one at a time.
  workers: 1,
  // A cold Render API can take most of a minute to answer the first request.
  timeout: deployed ? 120_000 : 60_000,
  expect: { timeout: deployed ? 30_000 : 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: deployed ?? 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // exactOptionalPropertyTypes: leave the key out, rather than undefined, for a deployed build.
  ...(deployed
    ? {}
    : {
        webServer: {
          command: 'npm run dev',
          cwd: '../..',
          // Proxied to the API, so this only answers once both servers are up.
          url: 'http://localhost:5173/health',
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        },
      }),
});
