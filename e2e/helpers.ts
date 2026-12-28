import { expect, type Locator, type Page } from '@playwright/test';

export const PHONES = [
  { width: 360, height: 780 },
  { width: 390, height: 844 },
];

export const DESKTOP = { width: 1280, height: 800 };

export type Mode = 'light' | 'dark';

export const MODES: Mode[] = ['light', 'dark'];

export const storeUi = (page: Page, ui: { mode?: Mode; view?: 'picks' | 'scores' }) =>
  page.addInitScript(
    (stored) => localStorage.setItem('persist:ui', JSON.stringify(stored)),
    Object.fromEntries(Object.entries(ui).map(([key, value]) => [key, JSON.stringify(value)]))
  );

export const simulate = async (page: Page) => {
  const simulateBtn = page.getByTestId('simulate-button');
  await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
  await simulateBtn.click();
  await expect(page.getByTestId('reset-button').first()).toBeVisible({ timeout: 30_000 });
};

export const contrastOf = (
  locator: Locator,
  drawnIn: 'color' | 'borderTopColor' = 'color',
  part?: '::placeholder'
): Promise<number> =>
  locator.evaluate(
    (element, [property, pseudo]) => {
      const canvas = document
        .createElement('canvas')
        .getContext('2d', { willReadFrequently: true })!;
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
      for (let node: Element | null = element; node; node = node.parentElement)
        ancestors.push(node);
      paint('#ffffff');
      ancestors.reverse().forEach((node) => paint(getComputedStyle(node).backgroundColor));
      const background = luminance();
      const style = getComputedStyle(element, pseudo);
      canvas.globalAlpha = Number(style.opacity);
      paint(style[property]);
      const drawn = luminance();

      return (Math.max(drawn, background) + 0.05) / (Math.min(drawn, background) + 0.05);
    },
    [drawnIn, part] as const
  );
