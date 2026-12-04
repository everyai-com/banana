import { API, expect, settled, test } from './fixtures';

test('a new user signs up, onboards, uses the Vault, and deletes the account', async ({ page, guard }) => {
  guard.allow(/401|Failed to load resource/); // the final sign-in attempt after deletion
  const email = `e2e+${Date.now()}@banana.dev`;
  await page.goto('/#/signup');
  await page.getByLabel('Your name').fill('E2E Tester');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('banana123');
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page.getByRole('heading', { name: "You're in control" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agree and continue' })).toBeDisabled();
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Agree and continue' }).click();

  // Conversational onboarding: Banana asks, you tap a reply.
  await expect(page.getByText(/Quick vibe check/)).toBeVisible();
  await page.getByRole('button', { name: /Aur khareed lunga/ }).click();
  await page.getByRole('button', { name: 'Abhi kuch nahi' }).click();
  await page.getByRole('button', { name: 'Baad mein' }).click();
  await expect(page.getByRole('button', { name: 'Talk to Banana' })).toBeVisible();

  // Empty states, not blank cards.
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', { name: 'Your portfolio' })).toBeVisible();
  await settled(page);
  await expect(page.getByText('Sab paisa, ek jagah.')).toBeVisible();
  await expect(page.getByText(/No goals yet/)).toBeVisible();
  await expect(page.getByText(/Your calls and chats with Banana show up here/)).toBeVisible();
  await expect(page.getByText(/Nothing on watch/)).toBeVisible();
  await expect(page.getByText(/NaN|Invalid Date|undefined/)).toHaveCount(0);

  await page.goto('/#/settings');
  await settled(page);
  await expect(page.getByText('Aggressive')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Call recording and transcripts' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'WhatsApp messages' })).toHaveAttribute('aria-checked', 'false');

  // Vault: add, the guard refuses an identifier, reveal, delete.
  await page.getByRole('button', { name: '+ Add' }).click();
  await page.getByLabel('Label').fill('Term insurance');
  await page.getByLabel('Details').fill('My PAN is ABCPE1234F');
  await page.getByRole('button', { name: 'Save to Vault' }).click();
  await expect(page.getByText(/never stores/i)).toBeVisible();
  await page.getByLabel('Details').fill('LIC Tech Term, nominee: spouse, papers in the blue file');
  await page.getByRole('button', { name: 'Save to Vault' }).click();
  await expect(page.getByText('Term insurance')).toBeVisible();
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page.getByText('papers in the blue file')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('Vault is empty')).toBeVisible();

  // Consent toggle persists.
  const marketing = page.getByRole('switch', { name: 'Product updates' });
  await marketing.click();
  await expect(marketing).toHaveAttribute('aria-checked', 'true');

  // Account deletion.
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page.getByRole('button', { name: 'Permanently delete' })).toBeDisabled();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Permanently delete' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('banana.token'))).toBeNull();
  const again = await page.request.post(`${API}/v1/auth/sign-in/email`, { data: { email, password: 'banana123' } });
  expect(again.status()).toBe(401);
});
