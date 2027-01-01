import { defineConfig, devices } from '@playwright/test';
import { ALLOWED_STATE, E2E_AUTH_ENV, E2E_BASE_URL, E2E_PORT } from './tests/e2e-auth';

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',

  use: {
    baseURL: E2E_BASE_URL,
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'signed-in',
      testMatch: [
        'homepage.spec.ts',
        'api.spec.ts',
        'hours.spec.ts',
        'invoices.spec.ts',
        'costs.spec.ts',
        'notes.spec.ts',
        'tasks.spec.ts',
        'capture.spec.ts',
        'search.spec.ts',
      ],
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: ALLOWED_STATE },
    },
    {
      name: 'mobile',
      testMatch: 'mobile.spec.ts',
      dependencies: ['setup'],
      use: {
        ...devices['Galaxy S24'],
        viewport: { width: 360, height: 780 },
        storageState: ALLOWED_STATE,
      },
    },
    {
      // Changes shared preferences (navigation, accent), so it runs after the other signed-in specs
      name: 'settings',
      testMatch: 'settings.spec.ts',
      dependencies: ['signed-in', 'mobile'],
      use: { ...devices['Desktop Chrome'], storageState: ALLOWED_STATE },
    },
    {
      name: 'signed-out',
      testMatch: ['signed-out.spec.ts', 'wrong-account.spec.ts'],
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    command: 'npm run build && npm run start',
    url: E2E_BASE_URL,
    // The server must run with the test-only auth env, or the setup cookies won't verify.
    reuseExistingServer: false,
    timeout: 180_000,
    env: { ...E2E_AUTH_ENV, PORT: E2E_PORT },
  },
});
