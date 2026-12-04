import { PRIYA, expect, settled, signIn, test } from './fixtures';

test.beforeEach(async ({ page }) => { await signIn(page, PRIYA); });

test('portfolio: value, allocation, holdings filter, goals, conversations, alerts @mobile', async ({ page }) => {
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { name: 'Your portfolio' })).toBeVisible();
  await settled(page);
  await expect(page.getByText('Current value', { exact: true })).toBeVisible();
  await expect(page.getByText('Allocation', { exact: true })).toBeVisible();
  await expect(page.getByText('HDFC Bank').locator('visible=true').first()).toBeVisible();
  // No placeholder copy for conversations that have content.
  await expect(page.getByText(/No summary yet|In progress…/)).toHaveCount(0);
  if ((page.viewportSize()?.width ?? 0) >= 640) {
    await page.getByRole('tab', { name: 'Stocks', exact: true }).click();
    await expect(page.locator('table').getByText('PPF account')).toHaveCount(0);
    await expect(page.getByText('HDFC Bank').locator('visible=true').first()).toBeVisible();
  }
});

test('goals show progress and a plan', async ({ page }) => {
  await page.goto('/#/goals');
  await expect(page.getByRole('heading', { name: 'Goals and plans' })).toBeVisible();
  await settled(page);
  await expect(page.getByText(/Saved across \d+ goals/)).toBeVisible();
  await expect(page.getByText('Emergency fund', { exact: true })).toBeVisible();
  await expect(page.getByText('Needed / mo').first()).toBeVisible();
  await expect(page.getByText(/\bNaN\b/)).toHaveCount(0);
});

test('calls and chats list every conversation with a title, and filters by channel @mobile', async ({ page }) => {
  await page.goto('/#/calls');
  await expect(page.getByRole('heading', { name: 'Calls and chats' })).toBeVisible();
  await settled(page);
  const items = page.locator('a[href^="#/calls/cnv_"]');
  await expect(items.first()).toBeVisible();
  await expect(page.getByText('In progress…')).toHaveCount(0);
  await page.getByRole('button', { name: 'Calls', exact: true }).click();
  await settled(page);
  await expect(page.locator('a[href^="#/calls/cnv_"]').first()).toContainText('Call');
  // A seeded call (fresh e2e calls are too short to get a summary).
  await page.locator('a[href^="#/calls/cnv_"]').filter({ hasText: 'emergency fund' }).first().click();
  await settled(page);
  await expect(page.getByText('Summary', { exact: true })).toBeVisible();
});

test('alerts: dismiss and restore round-trips', async ({ page }) => {
  await page.goto('/#/alerts');
  await settled(page);
  const row = page.locator('li', { hasText: 'INFY below ₹1,500' });
  await expect(row).toBeVisible();
  const first = row.getByRole('button', { name: /Dismiss|Restore/ });
  const was = await first.innerText();
  await first.click();
  await expect(row.getByRole('button', { name: was === 'Dismiss' ? 'Restore' : 'Dismiss' })).toBeVisible();
  await row.getByRole('button', { name: was === 'Dismiss' ? 'Restore' : 'Dismiss' }).click();
  await expect(row.getByRole('button', { name: was })).toBeVisible();
});

test('connected apps list providers without asking for passwords', async ({ page }) => {
  await page.goto('/#/apps');
  await settled(page);
  for (const name of ['WhatsApp', 'Google Calendar', 'CAMS statement', 'Zerodha Console']) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect · soon' }).first()).toBeDisabled();
});

test('settings: profile, consents, memory and activity load before they are shown @mobile', async ({ page }) => {
  await page.goto('/#/settings');
  await settled(page);
  await expect(page.getByText('Bengaluru', { exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Long-term memory' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Prefers explanations in Hinglish', { exact: false })).toBeVisible();
  await expect(page.locator('code').first()).toBeVisible();
});

test('a non-admin never sees the admin console', async ({ page }) => {
  await page.goto('/#/admin');
  await expect(page.getByRole('heading', { name: 'Your portfolio' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Admin/ })).toHaveCount(0);
});
