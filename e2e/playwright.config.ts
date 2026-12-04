import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against a running Banana: the live site by default, or a local one with
 *   E2E_BASE_URL=http://localhost:5173 E2E_API_URL=http://localhost:5173/api npm run e2e
 * They sign in as the seeded demo users (priya@ / admin@banana.dev, password banana123).
 * Tests tagged @llm (chat) and @voice (Ultravox call) reach paid services; skip them with --grep-invert "@llm|@voice".
 */
export default defineConfig({
  testDir: '.',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'https://banana-web-4xq.pages.dev',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grep: /@mobile/ },
  ],
});
