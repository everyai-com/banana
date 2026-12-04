import { expect, test, withFreshUser } from './fixtures';

test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

test('the call button connects to the voice agent and hangs up @voice', async ({ page }) => withFreshUser(page, async () => {
  await page.goto('/#/overview');
  await page.getByRole('button', { name: 'Call Banana' }).click();
  await expect(page.getByText(/Live · /)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Banana:/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'End call' }).click();
  await expect(page.getByRole('button', { name: 'Call Banana' })).toBeVisible();
}));
