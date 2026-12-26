import { test, expect, type Locator } from '@playwright/test';

const AA_CONTRAST = 4.5;

const contrastOf = (row: Locator): Promise<number> =>
  row.evaluate((element) => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const paint = (color: string) => {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
    };
    const luminance = () => {
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };

    const ancestors: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) ancestors.push(node);
    paint('#ffffff');
    ancestors.reverse().forEach((node) => paint(getComputedStyle(node).backgroundColor));
    const background = luminance();
    canvas.globalAlpha = Number(getComputedStyle(element).opacity);
    paint(getComputedStyle(element).color);
    const text = luminance();

    return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
  });

for (const mode of ['light', 'dark']) {
  test(`first-round bye text is readable in ${mode} for the darkest and lightest team colors`, async ({
    page,
  }) => {
    await page.addInitScript((storedMode) => {
      localStorage.setItem('persist:ui', JSON.stringify({ mode: JSON.stringify(storedMode) }));
    }, mode);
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
