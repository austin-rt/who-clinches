import { test, expect, type Route } from '@playwright/test';

const answerChat = (route: Route) =>
  route.fulfill({
    contentType: 'text/event-stream',
    body: [
      { type: 'delta', text: 'Checking the standings...' },
      { type: 'break' },
      { type: 'delta', text: 'Georgia leads the SEC.' },
      { type: 'done' },
    ]
      .map((event) => `data: ${JSON.stringify(event)}\n\n`)
      .join(''),
  });

test('chat drawer opens, sends message, streams response, and closes', async ({ page }) => {
  await page.route('**/api/chat', answerChat);
  await page.goto('/cfb/sec', { waitUntil: 'load' });

  const drawer = page.getByRole('dialog', { name: 'Chat' });
  await expect(drawer).not.toBeVisible();

  const searchBar = page.getByTestId('chat-trigger');
  await searchBar.fill('What does Alabama need to clinch?');
  await searchBar.press('Enter');

  await expect(drawer).toBeVisible();

  await expect(drawer.getByText('What does Alabama need to clinch?')).toBeVisible({
    timeout: 10_000,
  });

  const assistantBubble = drawer.locator('.chat-start .chat-bubble-received');
  await expect(assistantBubble).toHaveText(['Checking the standings...', 'Georgia leads the SEC.']);

  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(drawer).not.toBeVisible();
});

test('a resting chat says so, and the next question gets its answer', async ({ page }) => {
  let resting = true;
  await page.route('**/api/chat', (route) =>
    resting
      ? route.fulfill({ status: 503, json: { error: 'provider_limit', retryAfter: 60 } })
      : answerChat(route)
  );
  await page.goto('/cfb/sec', { waitUntil: 'load' });
  const searchBar = page.getByTestId('chat-trigger');
  await searchBar.fill('Who leads the SEC?');
  await searchBar.press('Enter');

  const notice = page.getByTestId('provider-limit-notice');
  await expect(notice).toContainText('The chat is resting.');

  resting = false;
  const drawer = page.getByRole('dialog', { name: 'Chat' });
  const input = drawer.getByTestId('chat-input');
  await input.fill('And now?');
  await input.press('Enter');

  await expect(drawer.locator('.chat-start .chat-bubble-received').last()).toHaveText(
    'Georgia leads the SEC.'
  );
  await expect(notice).not.toBeVisible();
});

test('open chat drawer locks background scroll on mobile and restores position on close', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/cfb/sec', { waitUntil: 'load' });

  const drawer = page.getByRole('dialog', { name: 'Chat' });
  await page.evaluate(() => window.scrollTo(0, 300));
  const scrollBeforeOpen = await page.evaluate(() => window.scrollY);
  expect(scrollBeforeOpen).toBeGreaterThan(0);
  await page.locator('.chat-search-send').dispatchEvent('click');
  await expect(drawer).toBeVisible();

  const locked = await page.evaluate(() => ({
    position: document.body.style.position,
    top: document.body.style.top,
  }));
  expect(locked.position).toBe('fixed');
  expect(locked.top).toBe(`-${scrollBeforeOpen}px`);

  await page.mouse.move(195, 400);
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await drawer.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(drawer).not.toBeVisible();

  expect(await page.evaluate(() => document.body.style.position)).toBe('');
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBeforeOpen);
});
