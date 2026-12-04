import { expect, test, withFreshUser } from './fixtures';

test.use({ permissions: ['microphone'], launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] } });

test('the call button connects to the voice agent and hangs up @voice', async ({ page }) => withFreshUser(page, async () => {
  await page.goto('/#/overview');
  await page.getByRole('button', { name: 'Call Banana' }).click();
  await expect(page.getByText(/Live · /)).toBeVisible({ timeout: 30_000 });
  // The call runs full-screen: live captions show what Banana says.
  await expect(page.getByRole('log', { name: 'Live captions' })).toContainText(/\w{3,}/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'End call' }).click();
  await expect(page.getByText(/Call done · /)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'Call Banana' })).toBeVisible();
}));
