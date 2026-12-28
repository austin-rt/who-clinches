import { test, expect, type Page } from '@playwright/test';
import { MODES, contrastOf, storeUi } from './helpers';

const FAN = 'fan@example.com';

const answerSignIn = async (page: Page, answers: { email: string | null; send?: number }) => {
  await page.route('**/api/chat/auth', (route) => {
    const method = route.request().method();
    if (method === 'GET') return route.fulfill({ json: { email: answers.email } });
    if (method === 'DELETE') {
      answers.email = null;
      return route.fulfill({ json: { signedOut: true } });
    }
    return route.fulfill({ status: answers.send ?? 200, json: {} });
  });
  return answers;
};

const askForLink = async (page: Page) => {
  await page.getByTestId('sign-in-email-input').fill(FAN);
  await page.getByTestId('sign-in-submit').click();
};

test('asking for a link says to check the email and does not look signed in', async ({ page }) => {
  await answerSignIn(page, { email: null });
  await page.goto('/', { waitUntil: 'load' });
  await page.getByTestId('sign-in-btn').click();

  await askForLink(page);

  await expect(page.getByTestId('sign-in-success')).toHaveText(
    'Check your email for a sign-in link.'
  );
  await expect(page.getByTestId('user-menu-btn')).toHaveCount(0);
});

test('a page left open is signed in once its link was opened in another tab', async ({ page }) => {
  const answers = await answerSignIn(page, { email: null });
  await page.goto('/', { waitUntil: 'load' });
  await page.getByTestId('sign-in-btn').click();
  await askForLink(page);
  await expect(page.getByTestId('sign-in-success')).toBeVisible();

  answers.email = FAN;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));

  await expect(page.getByTestId('user-menu-btn')).toBeVisible();
});

for (const [query, text] of [
  ['auth=success', 'Email verified!'],
  ['auth=success&credited=25', 'Email verified! 25 credits added.'],
]) {
  test(`opening a link with ${query} says so without opening the chat`, async ({ page }) => {
    await answerSignIn(page, { email: FAN });
    await page.goto(`/?${query}`, { waitUntil: 'load' });

    await expect(page.getByTestId('sign-in-notice')).toHaveText(text);
    await expect(page.getByTestId('sign-out-btn')).toBeVisible();
    await expect(page.getByTestId('chat-drawer')).toBeHidden();
    expect(new URL(page.url()).search).toBe('');
  });
}

for (const [reason, text] of [
  ['expired', 'This sign-in link has expired or was already used. Ask for a new one here.'],
  ['invalid', 'This sign-in link is incomplete. Ask for a new one here.'],
]) {
  test(`opening an ${reason} link says so and offers another`, async ({ page }) => {
    await answerSignIn(page, { email: null });
    await page.goto(`/?auth=${reason}`, { waitUntil: 'load' });
    await expect(page.getByTestId('sign-in-notice')).toHaveText(text);

    await askForLink(page);

    await expect(page.getByTestId('sign-in-success')).toBeVisible();
  });
}

for (const mode of MODES) {
  for (const [auth, kind] of [
    ['success', 'success'],
    ['invalid', 'error'],
  ]) {
    test(`the ${kind} notice of an opened link can be read in ${mode} mode`, async ({ page }) => {
      await storeUi(page, { mode });
      await answerSignIn(page, { email: null });
      await page.goto(`/?auth=${auth}`, { waitUntil: 'load' });
      const notice = page.getByTestId('sign-in-notice');
      await expect(notice).toBeVisible();

      expect(await contrastOf(notice)).toBeGreaterThanOrEqual(4.5);
    });
  }
}

test('the notice of a used link is gone once its replacement signed the visitor in', async ({
  page,
}) => {
  const answers = await answerSignIn(page, { email: null });
  await page.goto('/?auth=expired', { waitUntil: 'load' });
  await askForLink(page);
  await expect(page.getByTestId('sign-in-success')).toBeVisible();

  answers.email = FAN;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));

  await expect(page.getByTestId('user-email')).toHaveText(FAN);
  await expect(page.getByTestId('sign-in-notice')).toHaveCount(0);
});

test('opening a used link while signed in says so and asks for nothing', async ({ page }) => {
  await answerSignIn(page, { email: FAN });
  await page.goto('/?auth=expired', { waitUntil: 'load' });

  await expect(page.getByTestId('sign-in-notice')).toHaveText(
    'This sign-in link has expired or was already used. You are already signed in.'
  );
});

test('signing out after a refused message brings the chat back', async ({ page }) => {
  await answerSignIn(page, { email: FAN });
  await page.route('**/api/chat', (route) =>
    route.fulfill({ status: 429, json: { error: 'window_limit', windowResetsIn: 600_000 } })
  );
  await page.goto('/nfl', { waitUntil: 'load' });
  await page.getByTestId('chat-trigger').fill('Hello');
  await page.getByTestId('chat-trigger').press('Enter');
  await expect(page.getByTestId('chat-input')).toBeDisabled();
  await page.getByTestId('chat-backdrop').dispatchEvent('click');
  await expect(page.getByTestId('chat-drawer')).toBeHidden();

  await page.getByTestId('user-menu-btn').click();
  await page.getByTestId('sign-out-btn').click();
  await expect(page.getByTestId('sign-in-btn')).toBeVisible();
  await page.getByTestId('chat-trigger').press('Enter');

  await expect(page.getByTestId('chat-input')).toBeEnabled();
});

for (const [status, text] of [
  [400, 'Enter a valid email address.'],
  [429, 'A link was just sent to this address. Check your email, or try again in 2 minutes.'],
  [500, 'The email could not be sent. Try again.'],
] as const) {
  test(`a send answered with ${status} shows why and can be tried again`, async ({ page }) => {
    const answers = await answerSignIn(page, { email: null, send: status });
    await page.goto('/', { waitUntil: 'load' });
    await page.getByTestId('sign-in-btn').click();
    await askForLink(page);
    await expect(page.getByTestId('sign-in-error')).toHaveText(text);

    answers.send = 200;
    await page.getByTestId('sign-in-submit').click();

    await expect(page.getByTestId('sign-in-success')).toBeVisible();
  });
}

test('a sign-out that fails says so and stays signed in', async ({ page }) => {
  await page.route('**/api/chat/auth', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { email: FAN } })
      : route.fulfill({ status: 500, json: {} })
  );
  await page.goto('/', { waitUntil: 'load' });
  await page.getByTestId('user-menu-btn').click();

  await page.getByTestId('sign-out-btn').click();

  await expect(page.getByTestId('sign-in-notice')).toHaveText('Could not sign out. Try again.');
  await expect(page.getByTestId('sign-out-btn')).toBeVisible();
});

test('a verified visitor whose session cannot be read is told to reload', async ({ page }) => {
  await page.route('**/api/chat/auth', (route) => route.fulfill({ status: 500, json: {} }));
  await page.goto('/?auth=success', { waitUntil: 'load' });

  await expect(page.getByTestId('sign-in-notice')).toHaveText(
    'Email verified! Reload the page to finish signing in.'
  );
});

test('an address kept from an earlier visit does not look signed in', async ({ page }) => {
  await answerSignIn(page, { email: null });
  await page.addInitScript((email) => {
    localStorage.setItem('persist:chat', JSON.stringify({ email: JSON.stringify(email) }));
  }, FAN);
  await page.goto('/', { waitUntil: 'load' });

  await expect(page.getByTestId('sign-in-btn')).toBeVisible();
  await expect(page.getByTestId('user-menu-btn')).toHaveCount(0);
});

test('the chat shows no maintainer badge and no count once the maintainer signs out', async ({
  page,
}) => {
  await answerSignIn(page, { email: FAN });
  await page.route('**/api/chat', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body: 'data: {"type":"delta","text":"Hi"}\n\ndata: {"type":"done","maintainer":true}\n\n',
    })
  );
  await page.goto('/nfl', { waitUntil: 'load' });
  await page.getByTestId('chat-trigger').fill('Hello');
  await page.getByTestId('chat-trigger').press('Enter');
  await expect(page.getByTestId('maintainer-badge')).toBeVisible();
  await page.getByTestId('chat-backdrop').dispatchEvent('click');
  await expect(page.getByTestId('chat-drawer')).toBeHidden();

  await page.getByTestId('user-menu-btn').click();
  await page.getByTestId('sign-out-btn').click();
  await expect(page.getByTestId('sign-in-btn')).toBeVisible();
  await page.getByTestId('chat-trigger').press('Enter');
  await expect(page.getByTestId('chat-drawer')).toBeVisible();

  await expect(page.getByTestId('usage-display')).toHaveCount(0);
  await expect(page.getByTestId('maintainer-badge')).toHaveCount(0);
});
