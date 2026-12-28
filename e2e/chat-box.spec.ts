import { test, expect, type Page } from '@playwright/test';
import { MODES, PHONES, contrastOf, storeUi } from './helpers';

const LONGEST_EXAMPLE = { at: 2, text: 'What if the whole season plays out chalk?' };

const themesOf = async (page: Page) => {
  const themes = await page.evaluate(() => {
    const css = [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .map((rule) => rule.cssText)
      .join('\n');
    return [
      ...new Set(
        [...css.matchAll(/data-theme="?([\w-]+)"?\]\[data-mode/g)].map((match) => match[1])
      ),
    ];
  });
  expect(themes.length).toBeGreaterThan(10);
  return themes;
};

const setTheme = (page: Page, theme: string) =>
  page.evaluate((name) => (document.documentElement.dataset.theme = name), theme);

for (const mode of MODES) {
  test(`the chat box and its example can be made out in every theme in ${mode} mode`, async ({
    page,
  }) => {
    await storeUi(page, { mode });
    await page.goto('/nfl', { waitUntil: 'load' });
    const example = page.getByTestId('chat-example');
    await expect(example).toBeVisible();
    const box = page.locator('.chat-search-bar');
    const themes = await themesOf(page);

    const faint: string[] = [];
    for (const theme of themes) {
      await setTheme(page, theme);
      if ((await contrastOf(box, 'borderTopColor')) < 3) faint.push(`${theme} border`);
      if ((await contrastOf(example)) < 4.5) faint.push(`${theme} example`);
    }

    expect(faint).toEqual([]);
  });

  test(`the NFL filter box can be made out in every theme in ${mode} mode`, async ({ page }) => {
    await storeUi(page, { mode });
    await page.goto('/nfl', { waitUntil: 'load' });
    const box = page.getByTestId('filter-box');
    const input = page.getByTestId('filter-input');
    const themes = await themesOf(page);
    await page.addStyleTag({ content: '* { transition: none !important; }' });

    const faint: string[] = [];
    for (const state of ['closed', 'open']) {
      if (state === 'open') {
        await input.click();
        await expect(input).toHaveAttribute('aria-expanded', 'true');
      }
      for (const theme of themes) {
        await setTheme(page, theme);
        if ((await contrastOf(box, 'borderTopColor')) < 3) faint.push(`${theme} ${state} border`);
        if ((await contrastOf(input, 'color', '::placeholder')) < 4.5) {
          faint.push(`${theme} ${state} example`);
        }
      }
    }

    expect(faint).toEqual([]);
  });
}

for (const viewport of PHONES) {
  test(`the longest example can be read whole at ${viewport.width} px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.clock.setFixedTime(LONGEST_EXAMPLE.at);
    await page.goto('/', { waitUntil: 'load' });
    const example = page.getByTestId('chat-example');
    await expect(example).toHaveText(LONGEST_EXAMPLE.text);

    const text = await example.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { right, bottom } = range.getBoundingClientRect();
      return { right, bottom };
    });
    const send = (await page.locator('.chat-search-send').boundingBox())!;
    const box = (await page.locator('.chat-search-bar').boundingBox())!;

    expect(text.right).toBeLessThanOrEqual(send.x);
    expect(text.bottom).toBeLessThanOrEqual(box.y + box.height);
  });
}
