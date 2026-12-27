import { test, expect } from '@playwright/test';

test('a conference page shows an error when the season cannot be told', async ({ page }) => {
  await page.route('**/api/season-status', (route) =>
    route.fulfill({ status: 500, json: { error: 'No season', inSeason: false } })
  );

  await page.goto('/cfb/sec', { waitUntil: 'load' });

  await expect(page.getByTestId('games-error')).toHaveText('Error loading games');
});
