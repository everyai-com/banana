import { PASSWORD, PRIYA, expect, settled, test } from './fixtures';

test('signed-out visitors get the landing page, which links to sign-in @mobile', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('a wrong password shows an error and stays on sign-in', async ({ page, guard }) => {
  guard.allow(/401|Failed to load resource/);
  await page.goto('/#/login');
  await page.getByLabel('Email').fill(PRIYA);
  await page.getByLabel('Password').fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/invalid email or password/i)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('priya signs in, sees her portfolio, and signs out', async ({ page }) => {
  await page.goto('/#/login');
  await page.getByLabel('Email').fill(PRIYA);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Signing in lands on the voice-first Home.
  await expect(page.getByRole('button', { name: 'Talk to Banana' })).toBeVisible();
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { name: 'Your portfolio' })).toBeVisible();
  await settled(page);
  await expect(page.getByText('Current value', { exact: true })).toBeVisible();
  await expect(page.getByText(/₹[\d,]+/).first()).toBeVisible();
  await page.goto('/#/settings');
  await settled(page); // sign out after Settings has loaded, or its in-flight reads 401
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('banana.token'))).toBeNull();
});
