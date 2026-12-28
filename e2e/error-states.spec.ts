import { test, expect } from '@playwright/test';

test('invalid conference shows error page', async ({ page }) => {
  await page.goto('/cfb/fakeleague', { waitUntil: 'load' });

  await expect(page.getByTestId('error-heading')).toBeVisible();
  await expect(page.getByTestId('error-message')).toContainText('fakeleague');
});

test('a conference of the other sport shows the error page', async ({ page }) => {
  await page.goto('/cfb/afc', { waitUntil: 'load' });

  await expect(page.getByTestId('error-heading')).toBeVisible();
});

test('a name every object inherits is no NFL conference', async ({ page }) => {
  await page.goto('/nfl/constructor', { waitUntil: 'load' });

  await expect(page.getByTestId('nfl-error-heading')).toBeVisible();
});

for (const conf of ['constructor', 'afc']) {
  test(`the games of /cfb/${conf} answer 400`, async ({ request }) => {
    const response = await request.get(`/api/games/cfb/${conf}?season=2025`);

    expect([response.status(), (await response.json()).code]).toEqual([400, 'INVALID_CONFERENCE']);
  });
}

for (const [path, api] of [
  ['/nfl', '**/api/games/nfl*'],
  ['/cfb/sec', '**/api/games/cfb/sec*'],
]) {
  test(`${path} says only that the games did not load`, async ({ page }) => {
    await page.route(api, (route) => route.fulfill({ status: 500, json: { error: 'down' } }));
    await page.goto(path, { waitUntil: 'load' });

    await expect(page.getByTestId('games-error')).toHaveText('Error loading games', {
      timeout: 15_000,
    });
  });
}

test('Simulate is off when the games do not load again after a filter change', async ({ page }) => {
  await page.goto('/nfl/nfc', { waitUntil: 'load' });
  await expect(page.getByTestId('simulate-button')).toBeEnabled({ timeout: 15_000 });
  await page.route('**/api/games/nfl*', (route) =>
    route.fulfill({ status: 500, json: { error: 'down' } })
  );

  await page.getByTestId('filter-clear').click();

  await expect(page.getByTestId('games-error')).toBeVisible();
  await expect(page.getByTestId('simulate-button')).toBeDisabled();
});

test('invalid sport shows error page', async ({ page }) => {
  await page.goto('/hockey/sec', { waitUntil: 'load' });

  await expect(page.getByTestId('error-heading')).toBeVisible();
  await expect(page.getByTestId('error-message')).toContainText('hockey');
});
