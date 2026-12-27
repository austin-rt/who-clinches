import { test, expect, type Locator, type Page } from '@playwright/test';

const openInView = async (page: Page, path: string, view: 'picks' | 'scores') => {
  await page.addInitScript((storedView) => {
    localStorage.setItem(
      'persist:ui',
      JSON.stringify({ view: JSON.stringify(storedView), hideCompletedGames: 'false' })
    );
  }, view);
  await page.goto(path, { waitUntil: 'load' });
};

const losingSide = (week: Locator) => week.locator('button[aria-pressed="false"]').first();

const awayScore = (week: Locator) => week.getByTestId('score-input-away').first().locator('input');

for (const path of ['/nfl', '/cfb/sec']) {
  test(`${path}: Reset Week in Picks view leaves another week's pick alone`, async ({ page }) => {
    await openInView(page, path, 'picks');
    const keptWeek = page.getByTestId('week-2');
    const resetWeek = page.getByTestId('week-3');
    await expect(losingSide(keptWeek)).toBeVisible({ timeout: 15_000 });

    await losingSide(keptWeek).click();
    await losingSide(resetWeek).click();
    await resetWeek.getByTestId('week-reset-button').click();

    await expect(resetWeek.getByTestId('week-reset-button')).toHaveCount(0);
    await expect(keptWeek.getByTestId('week-reset-button')).toBeVisible();
  });

  test(`${path}: Reset Week in Scores view leaves another week's score alone`, async ({ page }) => {
    await openInView(page, path, 'scores');
    const keptWeek = page.getByTestId('week-2');
    const resetWeek = page.getByTestId('week-3');
    await expect(awayScore(keptWeek)).toBeVisible({ timeout: 15_000 });

    await awayScore(keptWeek).fill('77');
    await awayScore(resetWeek).fill('77');
    await awayScore(resetWeek).blur();
    await resetWeek.getByTestId('week-reset-button').click();

    await expect(awayScore(resetWeek)).not.toHaveValue('77');
    await expect(awayScore(keptWeek)).toHaveValue('77');
  });
}
