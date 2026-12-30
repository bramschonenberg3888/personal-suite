// Test-only auth settings for the Playwright web server. Not used by the real app.
// Set E2E_PORT when 3088 is taken, e.g. by a running dev server
export const E2E_PORT = process.env.E2E_PORT ?? '3088';
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const E2E_ALLOWED_EMAIL = 'e2e-allowed@example.test';
export const E2E_OTHER_EMAIL = 'someone-else@example.test';

export const E2E_AUTH_ENV = {
  BETTER_AUTH_SECRET: 'e2e-only-secret-never-use-outside-playwright-tests',
  BETTER_AUTH_URL: E2E_BASE_URL,
  AUTH_GOOGLE_ID: 'e2e-dummy-google-client-id',
  AUTH_GOOGLE_SECRET: 'e2e-dummy-google-client-secret',
  AUTH_ALLOWED_EMAIL: E2E_ALLOWED_EMAIL,
};

export const ALLOWED_STATE = 'playwright/.auth/allowed.json';
export const OTHER_STATE = 'playwright/.auth/other.json';
