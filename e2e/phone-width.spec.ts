import { test, expect, type Page } from '@playwright/test';

const PHONE = { width: 360, height: 780 };

const CONFERENCES = ['sec', 'acc', 'b1g', 'big12', 'pac', 'aac', 'mac', 'cusa', 'mwc', 'sunbelt'];

const simulateOnPhone = async (page: Page, path: string) => {
  await page.setViewportSize(PHONE);
  await page.goto(path, { waitUntil: 'load' });

  const simulateBtn = page.getByTestId('simulate-button');
  await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
  await simulateBtn.click();
  await expect(page.getByTestId('reset-button').first()).toBeVisible({ timeout: 30_000 });
};

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

test('/nfl does not scroll sideways on a phone after Simulate', async ({ page }) => {
  await simulateOnPhone(page, '/nfl');

  expect(await pageWidth(page)).toBe(PHONE.width);
});

test('the share box keeps the page margin on a phone', async ({ page }) => {
  await simulateOnPhone(page, '/cfb/sec');
  const shareBox = page.getByTestId('share-section');
  await expect(shareBox).toBeVisible({ timeout: 10_000 });

  const { x, width } = (await shareBox.boundingBox())!;
  expect(x + width).toBeLessThanOrEqual(344);
});

for (const conf of CONFERENCES) {
  test(`/cfb/${conf} does not scroll sideways on a phone after Simulate`, async ({ page }) => {
    await simulateOnPhone(page, `/cfb/${conf}`);
    await expect(page.getByTestId('championship-matchup')).toBeVisible();
    await expect(page.getByTestId('share-section')).toBeVisible({ timeout: 10_000 });

    expect(await pageWidth(page)).toBe(PHONE.width);
  });
}
