import { test as base, expect, type Page } from '@playwright/test';

export const API = process.env.E2E_API_URL ?? 'https://banana-api.everyai-com.workers.dev';
export const PASSWORD = 'banana123';
export const PRIYA = 'priya@banana.dev';
export const ADMIN = 'admin@banana.dev';

/** Signs in through the API and drops the bearer token where the web app keeps it. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  const res = await page.request.post(`${API}/v1/auth/sign-in/email`, { data: { email, password } });
  expect(res.ok(), `sign-in ${email}: ${res.status()}`).toBeTruthy();
  const token = res.headers()['set-auth-token'];
  expect(token).toBeTruthy();
  await page.addInitScript((t) => localStorage.setItem('banana.token', t), token);
  return token;
}

/** Waits until no loading skeleton is left on screen. */
export async function settled(page: Page) {
  await expect(page.locator('.animate-pulse')).toHaveCount(0);
}

type Problems = { problems: string[]; allow: (re: RegExp) => void };

/**
 * Every test fails on a console error, an uncaught exception or a 5xx from the API,
 * unless it said up front which ones it expects (e.g. a 401 for a wrong password).
 */
export const test = base.extend<{ guard: Problems }>({
  guard: [async ({ page }, use) => {
    const problems: string[] = [];
    const allowed: RegExp[] = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()} ${m.location().url}`); });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 500) problems.push(`http ${r.status()} ${r.request().method()} ${r.url()}`); });
    await use({ problems, allow: (re) => allowed.push(re) });
    const left = problems.filter((p) => !allowed.some((re) => re.test(p)));
    expect(left, 'console errors / 5xx responses').toEqual([]);
  }, { auto: true }],
});
export { expect };
