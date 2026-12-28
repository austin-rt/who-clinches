import { test, expect } from '@playwright/test';
import { DESKTOP, PHONES, simulate, storeUi } from './helpers';

const PAGE_MARGIN = 16;
const [SMALL_PHONE] = PHONES;

for (const path of ['/nfl', '/cfb/sec']) {
  for (const viewport of [SMALL_PHONE, DESKTOP]) {
    test(`${path} at ${viewport.width} px shows Reset and Simulate at one height`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(path, { waitUntil: 'load' });
      await simulate(page);

      const reset = (await page.getByTestId('reset-button').last().boundingBox())!;
      const simulateBox = (await page.getByTestId('simulate-button').boundingBox())!;

      expect(reset.height).toBe(simulateBox.height);
    });
  }

  test(`${path} keeps the page margin around Reset and Simulate on a phone`, async ({ page }) => {
    await page.setViewportSize(SMALL_PHONE);
    await page.goto(path, { waitUntil: 'load' });
    await simulate(page);

    const reset = (await page.getByTestId('reset-button').last().boundingBox())!;
    const simulateBox = (await page.getByTestId('simulate-button').boundingBox())!;

    expect([reset.x, SMALL_PHONE.width - simulateBox.x - simulateBox.width]).toEqual([
      PAGE_MARGIN,
      PAGE_MARGIN,
    ]);
  });

  test(`${path} puts two games side by side in Picks view on a phone`, async ({ page }) => {
    await page.setViewportSize(SMALL_PHONE);
    await storeUi(page, { view: 'picks' });
    await page.goto(path, { waitUntil: 'load' });
    const games = page
      .getByTestId('week-3')
      .locator('[data-testid^="game-"]')
      .filter({ has: page.getByTestId('pick-away') });
    await expect(games.first()).toBeVisible({ timeout: 15_000 });

    const [first, second] = [
      (await games.nth(0).boundingBox())!,
      (await games.nth(1).boundingBox())!,
    ];

    expect(second.y).toBe(first.y);
  });
}

test('the count of games stays on one line on a phone', async ({ page }) => {
  await page.setViewportSize(SMALL_PHONE);
  await page.goto('/nfl', { waitUntil: 'load' });
  const count = page.getByTestId('game-count').first();
  await expect(count).toBeVisible({ timeout: 15_000 });

  const lines = await count.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
  });

  expect(lines).toBe(1);
});

test('a long venue wraps as one line of text on a phone', async ({ page }) => {
  await page.setViewportSize(SMALL_PHONE);
  await storeUi(page, { view: 'scores' });
  await page.goto('/nfl', { waitUntil: 'load' });
  const venue = page.getByTestId('venue').filter({ hasText: 'Lincoln Financial Field' }).first();
  await expect(venue).toBeVisible({ timeout: 15_000 });

  const rowStarts = await venue.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const starts = new Map<number, number>();
    for (const { top, left } of range.getClientRects()) {
      const row = Math.round(top);
      starts.set(row, Math.min(starts.get(row) ?? Infinity, Math.round(left)));
    }
    return [...starts.values()];
  });

  expect(rowStarts.length).toBeGreaterThan(1);
  expect(new Set(rowStarts).size).toBe(1);
});
