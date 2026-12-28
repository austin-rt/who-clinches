import { test, expect, type Page } from '@playwright/test';
import { DESKTOP, MODES, PHONES, simulate, storeUi } from './helpers';

const LOGO_HOST = '**://a.espncdn.com/**';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

const teamLogoSets = (page: Page) =>
  page.locator('img[src*="teamlogos"]:not([data-testid="bracket-logo"])').evaluateAll((images) => {
    const sources = images.map((image) => decodeURIComponent((image as HTMLImageElement).src));
    const teams = sources.filter((source) => !source.includes('/leagues/'));
    return [...new Set(teams.map((source) => source.match(/teamlogos\/\w+\/([\w-]+)\//)![1]))];
  });

const LOGO_SETS = { light: ['500'], dark: ['500-dark'] };

for (const mode of MODES) {
  for (const path of ['/', '/nfl', '/nfl/nfc/west/lar', '/cfb/b1g']) {
    test(`${path} draws its team logos from the ${mode} set in ${mode} mode`, async ({ page }) => {
      await storeUi(page, { mode });
      await page.route(LOGO_HOST, (route) => route.abort());
      await page.goto(path, { waitUntil: 'load' });
      await expect(page.locator('html')).toHaveAttribute('data-mode', mode);
      if (path !== '/') await simulate(page);

      await expect.poll(() => teamLogoSets(page)).toEqual(LOGO_SETS[mode]);
    });
  }

  test(`the NFL bracket puts every logo on white in ${mode} mode`, async ({ page }) => {
    await storeUi(page, { mode });
    await page.goto('/nfl', { waitUntil: 'load' });
    await simulate(page);
    const logos = page.getByTestId('bracket-logo');
    await expect(logos).toHaveCount(14);

    const looks = await logos.evaluateAll((images) =>
      images.map((image) => [
        getComputedStyle(image).backgroundColor,
        (image as HTMLImageElement).src.includes('/500/'),
      ])
    );

    expect([...new Set(looks.map(String))]).toEqual(['rgb(255, 255, 255),true']);
  });
}

for (const place of ['nav-menu-CFB', 'conference-grid']) {
  test(`every conference logo in ${place} is on white in dark mode`, async ({ page }) => {
    await storeUi(page, { mode: 'dark' });
    await page.goto('/', { waitUntil: 'load' });
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark');

    const backgrounds = await page
      .getByTestId(place)
      .locator('img')
      .evaluateAll((images) => images.map((image) => getComputedStyle(image).backgroundColor));

    expect(backgrounds).toEqual(Array(10).fill('rgb(255, 255, 255)'));
  });
}

for (const viewport of [PHONES[0], DESKTOP]) {
  for (const path of ['/cfb/sec', '/nfl']) {
    for (const view of ['picks', 'scores'] as const) {
      test(`${path} at ${viewport.width} px in ${view} keeps Simulate in place as logos load`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await storeUi(page, { view });
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        await page.route(LOGO_HOST, async (route) => {
          await held;
          await route.fulfill({ body: PNG, contentType: 'image/png' });
        });
        await page.goto(path, { waitUntil: 'domcontentloaded' });
        const simulateBtn = page.getByTestId('simulate-button');
        await expect(simulateBtn).toBeEnabled({ timeout: 15_000 });
        const logos = page.getByTestId('game-team-logo');
        await expect(logos.first()).toBeAttached();
        const buttonTop = () =>
          simulateBtn.evaluate((button) =>
            Math.round(button.getBoundingClientRect().top + window.scrollY)
          );
        const topBefore = await buttonTop();

        release();
        await expect
          .poll(() =>
            logos.evaluateAll((images) =>
              images.every((image) => (image as HTMLImageElement).naturalWidth > 0)
            )
          )
          .toBe(true);

        expect(await buttonTop()).toBe(topBefore);
      });
    }
  }
}

test('the first tap on Simulate works while the logos are still loading', async ({ page }) => {
  await page.setViewportSize(PHONES[0]);
  await page.route(LOGO_HOST, () => {});
  await page.goto('/cfb/sec', { waitUntil: 'domcontentloaded' });

  await simulate(page);

  await expect(page.getByTestId('championship-matchup')).toBeVisible();
});
