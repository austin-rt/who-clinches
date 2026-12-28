import { test, expect } from '@playwright/test';
import { DESKTOP, PHONES } from './helpers';

const MENUS = [
  { name: 'NFL', path: '/nfl/afc' },
  { name: 'CFB', path: '/cfb/acc' },
];

const START = '/feedback';

test.describe('with a mouse', () => {
  test.use({ viewport: DESKTOP });

  for (const { name, path } of MENUS) {
    test(`choosing an entry closes the ${name} menu`, async ({ page }) => {
      await page.goto(START, { waitUntil: 'load' });
      const menu = page.getByTestId(`nav-menu-${name}`);
      await page.getByTestId(`nav-${name}`).hover();
      await expect(menu).toBeVisible();

      await page.getByTestId(`nav-link-${path}`).click();
      await page.waitForURL(`**${path}`);
      await page.mouse.move(640, 790);

      await expect(menu).toBeHidden();
    });

    test(`pointing at ${name} again after a choice opens its menu again`, async ({ page }) => {
      await page.goto(START, { waitUntil: 'load' });
      const menu = page.getByTestId(`nav-menu-${name}`);
      await page.getByTestId(`nav-${name}`).hover();
      await page.getByTestId(`nav-link-${path}`).click();
      await page.waitForURL(`**${path}`);
      await expect(menu).toBeHidden();
      await page.mouse.move(640, 790);

      await page.getByTestId(`nav-${name}`).hover();

      await expect(menu).toBeVisible();
    });

    test(`a keyboard opens the ${name} menu and chooses an entry`, async ({ page }) => {
      await page.goto(START, { waitUntil: 'load' });
      const menu = page.getByTestId(`nav-menu-${name}`);
      const firstLink = menu.getByRole('link', { includeHidden: true }).first();
      const firstPath = await firstLink.evaluate((link) => link.dataset.testid!.slice(9));

      await page.getByTestId(`nav-${name}`).focus();
      await expect(menu).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(firstLink).toBeFocused();
      await page.keyboard.press('Enter');

      await page.waitForURL(`**${firstPath}`);
      await expect(menu).toBeHidden();
    });

    test(`Escape closes the ${name} menu and Tab goes past its entries`, async ({ page }) => {
      await page.goto(START, { waitUntil: 'load' });
      const menu = page.getByTestId(`nav-menu-${name}`);
      await page.getByTestId(`nav-${name}`).focus();
      await page.keyboard.press('Tab');
      await expect(menu).toBeVisible();

      await page.keyboard.press('Escape');

      await expect(menu).toBeHidden();
      await expect(page.getByTestId(`nav-${name}`)).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(menu.locator(':focus')).toHaveCount(0);
    });

    for (const key of ['Enter', ' ']) {
      test(`${key === ' ' ? 'Space' : key} opens the ${name} menu again after Escape`, async ({
        page,
      }) => {
        await page.goto(START, { waitUntil: 'load' });
        const menu = page.getByTestId(`nav-menu-${name}`);
        await page.getByTestId(`nav-${name}`).focus();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();

        await page.keyboard.press(key);

        await expect(menu).toBeVisible();
      });
    }

    test(`a click opens the ${name} menu again after Escape, with the pointer still on it`, async ({
      page,
    }) => {
      await page.goto(START, { waitUntil: 'load' });
      const menu = page.getByTestId(`nav-menu-${name}`);
      await page.getByTestId(`nav-${name}`).hover();
      await page.getByTestId(`nav-${name}`).focus();
      await expect(menu).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();

      await page.getByTestId(`nav-${name}`).click();

      await expect(menu).toBeVisible();
    });
  }
});

for (const viewport of PHONES) {
  test.describe(`on a ${viewport.width} px phone`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    for (const { name, path } of MENUS) {
      test(`the ${name} menu fits and closes after a choice`, async ({ page }) => {
        await page.goto(START, { waitUntil: 'load' });
        const menu = page.getByTestId(`nav-menu-${name}`);
        await page.getByTestId(`nav-${name}`).tap();
        await expect(menu).toBeVisible();

        const { x, width } = (await menu.boundingBox())!;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + width).toBeLessThanOrEqual(viewport.width);

        await page.getByTestId(`nav-link-${path}`).tap();
        await page.waitForURL(`**${path}`);

        await expect(menu).toBeHidden();
      });
    }
  });
}
