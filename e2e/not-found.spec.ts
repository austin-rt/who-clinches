import { test, expect } from '@playwright/test';
import { MODES, contrastOf, storeUi } from './helpers';

for (const mode of MODES) {
  test(`a page that does not exist follows ${mode} mode, whatever the device prefers`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: mode === 'light' ? 'dark' : 'light' });
    await storeUi(page, { mode });
    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
    const siteColor = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);

    const response = await page.goto('/nothing-here', { waitUntil: 'load' });

    expect(response!.status()).toBe(404);
    await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
    await expect(page.locator('body')).toHaveCSS('background-color', siteColor);
    const home = page.getByTestId('breadcrumb').getByRole('link');
    await expect.poll(() => contrastOf(home)).toBeGreaterThanOrEqual(4.5);
    const heading = page.getByTestId('not-found-heading');
    await expect.poll(() => contrastOf(heading)).toBeGreaterThanOrEqual(4.5);
  });
}

test('a conference that does not exist asks for no games', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/games')) asked.push(pathname);
  });
  const season = page.waitForResponse('**/api/season-status');
  await page.goto('/cfb/anything', { waitUntil: 'load' });
  await expect(page.getByTestId('error-heading')).toBeVisible();
  await season;
  await page.waitForTimeout(500);

  expect(asked).toEqual([]);
});

test('the not-found page leads home', async ({ page }) => {
  await page.goto('/admin', { waitUntil: 'load' });

  await page.getByTestId('not-found-home').click();

  await expect(page.getByTestId('home-heading')).toBeVisible();
});
