import { test, expect, type Page } from '@playwright/test';
import { DESKTOP, PHONES } from './helpers';

const NO_MESSAGES = { freeRemaining: 0, creditsRemaining: 0 };

const ask = async (page: Page, question: string) => {
  await page.goto('/nfl', { waitUntil: 'load' });
  await page.getByTestId('chat-trigger').fill(question);
  await page.getByTestId('chat-trigger').press('Enter');
};

const refuse = (page: Page, windowResetsIn: number) =>
  page.route('**/api/chat', (route) =>
    route.fulfill({
      status: 429,
      json: { error: 'window_limit', windowResetsIn, ...NO_MESSAGES },
    })
  );

const messageBoxStyle = (page: Page) =>
  page
    .getByTestId('chat-input')
    .locator('xpath=..')
    .evaluate((form) => {
      const { paddingTop, paddingBottom, pointerEvents } = getComputedStyle(form);
      return { paddingTop, paddingBottom, pointerEvents };
    });

for (const viewport of [PHONES[0], DESKTOP]) {
  test(`the message box keeps its margins while it is disabled at ${viewport.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await refuse(page, 60_000);
    await ask(page, 'Hello');
    await expect(page.getByTestId('chat-input')).toBeDisabled();

    expect(await messageBoxStyle(page)).toEqual({
      paddingTop: '12px',
      paddingBottom: '12px',
      pointerEvents: 'none',
    });
  });
}

test('the count is full again once the wait after a refused message ends', async ({ page }) => {
  await refuse(page, 4_000);
  await ask(page, 'Hello');
  await expect(page.getByTestId('rate-limit-section')).toBeVisible();

  await expect(page.getByTestId('usage-display')).toHaveText('Remaining Messages:2/2', {
    timeout: 10_000,
  });
  await expect(page.getByTestId('chat-input')).toBeEnabled();
});

test('the notice goes once the wait after the last free message ends', async ({ page }) => {
  const usage = { ...NO_MESSAGES, source: 'free', windowResetsIn: 4_000 };
  await page.route('**/api/chat', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: `data: {"type":"delta","text":"Hi"}\n\ndata: ${JSON.stringify({ type: 'done', usage })}\n\n`,
    })
  );
  await ask(page, 'Hello');
  await expect(page.getByTestId('usage-display')).toContainText('run out of free messages');

  await expect(page.getByTestId('usage-display')).toHaveText('Remaining Messages:2/2', {
    timeout: 10_000,
  });
});

test('a message waiting for its turn is dimmed', async ({ page }) => {
  await page.route('**/api/chat', () => {});
  await ask(page, 'First');
  await expect(page.getByTestId('chat-stop-btn')).toBeVisible();
  await page.getByTestId('chat-input').fill('Second');
  await page.getByTestId('chat-input').press('Enter');

  await expect(page.getByTestId('chat-message-list').getByText('Second')).toHaveCSS(
    'opacity',
    '0.5'
  );
});
