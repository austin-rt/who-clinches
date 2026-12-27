import { test, expect } from '@playwright/test';

test.use({ timezoneId: 'America/New_York' });

test('Scores view lists the opening week from its first date to its last', async ({ page }) => {
  await page.goto('/nfl', { waitUntil: 'load' });
  await page.getByTestId('view-scores').click();

  const dayHeadings = page.getByTestId('day-heading');
  await expect(dayHeadings.first()).toBeVisible({ timeout: 15_000 });

  expect((await dayHeadings.allTextContents()).slice(0, 4)).toEqual([
    'Thursday, Sep 4',
    'Friday, Sep 5',
    'Sunday, Sep 7',
    'Monday, Sep 8',
  ]);
});
