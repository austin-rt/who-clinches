import { test, expect } from '@playwright/test';

const PHONE = { width: 390, height: 844 };

for (const path of ['/nfl', '/cfb/sec']) {
  test(`${path} does not scroll sideways on a phone once Reset shows`, async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto(path, { waitUntil: 'load' });

    const simulateBtn = page.getByTestId('simulate-button');
    await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
    await simulateBtn.click();
    await expect(page.getByTestId('reset-button').first()).toBeVisible({ timeout: 30_000 });

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
  });
}
