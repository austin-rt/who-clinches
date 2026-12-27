import { test, expect, type Page } from '@playwright/test';
import { DESKTOP, PHONES } from './helpers';

const PLACE = 200;

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

const answerSlowly = (page: Page) =>
  page.route('**/api/games/nfl*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });

const openScrolled = async (page: Page, path: string) => {
  await answerSlowly(page);
  await page.goto(path, { waitUntil: 'load' });
  await expect(page.getByTestId('simulate-button')).toBeEnabled({ timeout: 15_000 });
  await page.evaluate((top) => window.scrollTo(0, top), PLACE);
  await expect.poll(() => scrollY(page)).toBe(PLACE);
};

const watchPlaces = (page: Page) =>
  page.evaluateHandle(() => {
    const places = [Math.round(window.scrollY)];
    window.addEventListener('scroll', () => places.push(Math.round(window.scrollY)));
    return places;
  });

const chooseNorth = async (page: Page) => {
  await page.getByTestId('filter-input').focus();
  await page.getByTestId('filter-option-/nfl/nfc/north').click();
  await page.waitForURL('**/nfl/nfc/north');
  await expect(page.getByTestId('nfl-heading')).toHaveText('NFC North');
};

const CHANGES = [
  {
    name: 'adding a filter',
    from: '/nfl/nfc',
    to: '/nfl/nfc/north',
    change: chooseNorth,
  },
  {
    name: 'removing a filter',
    from: '/nfl/nfc/north',
    to: '/nfl/nfc',
    change: (page: Page) => page.getByTestId('filter-chip-North').click(),
  },
  {
    name: 'removing a filter with Backspace',
    from: '/nfl/nfc/north',
    to: '/nfl/nfc',
    change: async (page: Page) => {
      await page.getByTestId('filter-input').focus();
      await page.keyboard.press('Backspace');
    },
  },
  {
    name: 'Clear all',
    from: '/nfl/nfc/north',
    to: '/nfl',
    change: (page: Page) => page.getByTestId('filter-clear').click(),
  },
];

for (const viewport of [PHONES[1], DESKTOP]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    for (const { name, from, to, change } of CHANGES) {
      test(`${name} keeps the place on the page`, async ({ page }) => {
        await openScrolled(page, from);
        const places = await watchPlaces(page);

        await change(page);
        await page.waitForURL(`**${to}`);
        await expect(page.getByTestId('breadcrumb')).toContainText(to.split('/').pop()!, {
          ignoreCase: true,
        });
        await expect(page.getByTestId('simulate-button')).toBeEnabled({ timeout: 15_000 });

        expect([...new Set(await places.jsonValue())]).toEqual([PLACE]);
      });
    }

    test('Back after a filter change returns to the earlier place', async ({ page }) => {
      await openScrolled(page, '/nfl/nfc');
      await chooseNorth(page);
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(() => scrollY(page)).toBe(0);

      await page.goBack();
      await page.waitForURL('**/nfl/nfc');

      await expect.poll(() => scrollY(page)).toBe(PLACE);
    });
  });
}
