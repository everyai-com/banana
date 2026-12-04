import { expect, settled, test, withFreshUser } from './fixtures';

test('chat: a new chat shows the question at once, gets a reply, and appears in the list @llm', async ({ page }) => withFreshUser(page, async () => {
  await page.goto('/#/calls/new');
  await settled(page);
  const q = `What is an index fund? (e2e ${Date.now()})`;
  await page.getByLabel('Message Banana').fill(q);
  await page.getByRole('button', { name: 'Send' }).click();
  // Optimistic: the question and a typing indicator show while the model works.
  await expect(page.getByText(q)).toBeVisible();
  await expect(page.getByLabel('Banana is typing')).toBeVisible();
  await page.waitForURL(/#\/calls\/cnv_/, { timeout: 60_000 });
  await settled(page);
  await expect(page.locator('li', { hasText: '🍌 Banana' }).first()).toBeVisible();
  // The new conversation is listed, titled by what was asked.
  await expect(page.locator('a[href^="#/calls/cnv_"]').filter({ hasText: q }).first()).toBeVisible();

  const q2 = 'In one line, how is it different from an active fund?';
  await page.getByLabel('Message Banana').fill(q2);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText(q2)).toBeVisible();
  await expect(page.getByLabel('Banana is typing')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('li', { hasText: '🍌 Banana' })).toHaveCount(2);
}));
