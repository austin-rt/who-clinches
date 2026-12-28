import { test, expect } from '@playwright/test';

test('a conference page shows an error when the season cannot be told', async ({ page }) => {
  await page.route('**/api/season-status', (route) =>
    route.fulfill({ status: 500, json: { error: 'No season', inSeason: false } })
  );

  await page.goto('/cfb/sec', { waitUntil: 'load' });

  await expect(page.getByTestId('games-error')).toHaveText('Error loading games');
});

for (const [what, api] of [
  ['the season', '**/api/season-status'],
  ['the games', '**/api/games/cfb/sec*'],
]) {
  test(`Current Standings says it did not load when ${what} cannot be read`, async ({ page }) => {
    await page.route(api, (route) => route.fulfill({ status: 500, json: { error: 'down' } }));
    await page.goto('/cfb/sec', { waitUntil: 'load' });
    await expect(page.getByTestId('games-error')).toBeVisible({ timeout: 15_000 });

    await page.getByTestId('standings-title').click({ force: true });

    await expect(page.getByTestId('standings-error')).toHaveText('Error loading standings', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('games-error')).toBeVisible();
  });
}
