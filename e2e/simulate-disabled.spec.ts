import { test, expect } from '@playwright/test';

test('the Simulate button is dimmed only while there is nothing to simulate', async ({ page }) => {
  let hasGames = false;
  await page.route('**/api/games/nfl', async (route) => {
    const response = await route.fetch();
    const season = await response.json();
    await route.fulfill({ response, json: hasGames ? season : { ...season, events: [] } });
  });
  const simulateBtn = page.getByTestId('simulate-button');

  await page.goto('/nfl', { waitUntil: 'load' });
  await expect(page.getByTestId('nfl-no-games')).toBeVisible({ timeout: 15_000 });
  await expect(simulateBtn).toHaveCSS('opacity', '0.5');

  hasGames = true;
  await page.reload({ waitUntil: 'load' });
  await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
  await expect(simulateBtn).toHaveCSS('opacity', '1');
});
