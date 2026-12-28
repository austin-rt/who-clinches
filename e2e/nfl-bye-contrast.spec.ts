import { test, expect } from '@playwright/test';
import { MODES, contrastOf, storeUi } from './helpers';

const AA_CONTRAST = 4.5;

for (const mode of MODES) {
  test(`first-round bye text is readable in ${mode} for the darkest and lightest team colors`, async ({
    page,
  }) => {
    await storeUi(page, { mode });
    await page.route('**/api/simulate/nfl', async (route) => {
      const response = await route.fetch();
      const result = await response.json();
      result.bracket.afc[0].color = '000000';
      result.bracket.nfc[0].color = 'ffffff';
      await route.fulfill({ response, json: result });
    });
    await page.goto('/nfl', { waitUntil: 'load' });

    const simulateBtn = page.getByTestId('simulate-button');
    await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
    await simulateBtn.click();

    const byes = page.getByTestId('first-round-bye');
    await expect(byes).toHaveCount(2, { timeout: 30_000 });
    await expect(page.locator('html')).toHaveAttribute('data-mode', mode);

    expect(await contrastOf(byes.first())).toBeGreaterThanOrEqual(AA_CONTRAST);
    expect(await contrastOf(byes.last())).toBeGreaterThanOrEqual(AA_CONTRAST);
  });
}
