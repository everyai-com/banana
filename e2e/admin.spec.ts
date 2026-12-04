import { ADMIN, expect, settled, signIn, test } from './fixtures';

test.beforeEach(async ({ page }) => { await signIn(page, ADMIN); });

test('admin: stats, conversation review, users and waitlist', async ({ page }) => {
  await page.goto('/#/admin');
  await expect(page.getByRole('heading', { name: 'Admin' })).toBeVisible();
  await settled(page);
  for (const l of ['Users', 'Waiting', 'Conversations', 'Last 7 days']) await expect(page.getByText(l, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('—', { exact: true })).toHaveCount(0);
  await page.locator('a[href^="#/admin/review/cnv_"]').filter({ hasNotText: /(^|\D)0 (msgs|messages)/ }).first().click();
  await settled(page);
  await expect(page.locator('ol li').first()).toBeVisible();

  await page.getByRole('link', { name: 'Users' }).click();
  await settled(page);
  await expect(page.getByText('priya@banana.dev')).toBeVisible();
  await expect(page.getByText(/Invalid Date/)).toHaveCount(0);

  await page.getByRole('link', { name: 'Waitlist' }).click();
  await settled(page);
  await expect(page.locator('table, :text("Waitlist is empty")').first()).toBeVisible();
});
