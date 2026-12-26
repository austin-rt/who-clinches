import { test, expect, type Page } from '@playwright/test';

const PACKERS_AT_COWBOYS = 'game-401772921';

const simulate = async (page: Page) => {
  const simulateBtn = page.getByTestId('simulate-button');
  await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
  await simulateBtn.click();
  await expect(page.getByTestId('nfl-standings')).toBeVisible({ timeout: 30_000 });
};

test('a finished tie counts as a tie until the visitor picks a winner, and again after Reset', async ({
  page,
}) => {
  await page.goto('/nfl', { waitUntil: 'load' });

  await simulate(page);
  await expect(page.getByTestId('record-GB')).toHaveText('9-7-1');
  await expect(page.getByTestId('record-DAL')).toHaveText('7-9-1');

  await page.getByTestId(PACKERS_AT_COWBOYS).getByTestId('pick-away').click();
  await simulate(page);
  await expect(page.getByTestId('record-GB')).toHaveText('10-7');
  await expect(page.getByTestId('record-DAL')).toHaveText('7-10');

  await page.getByTestId('reset-button').first().click();
  await simulate(page);
  await expect(page.getByTestId('record-GB')).toHaveText('9-7-1');
});
