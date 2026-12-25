import type { UserInfo } from 'cfbd';
import { getAlertThreshold } from '@/lib/cfb/helpers/email-alerts';

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const FREE_TIER_THRESHOLD = getAlertThreshold(0);

const freeTier = (remainingCalls: number): UserInfo => ({ patronLevel: 0, remainingCalls });

describe('sendLowCallsAlert', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();
  let sendLowCallsAlert: (userInfo: UserInfo) => Promise<void>;

  beforeEach(async () => {
    jest.resetModules();
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ ok: true });
    global.fetch = mockFetch;
    process.env = { ...originalEnv, RESEND_API_KEY: 'test-key' };
    ({ sendLowCallsAlert } = await import('@/lib/cfb/helpers/email-alerts'));
  });

  afterAll(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
  });

  it('emails the remaining calls when they are below the threshold', async () => {
    await sendLowCallsAlert(freeTier(FREE_TIER_THRESHOLD - 1));

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(JSON.parse(init.body).subject).toBe(
      `[CFBD API] Low Remaining Calls: ${FREE_TIER_THRESHOLD - 1}`
    );
  });

  it('sends nothing at the threshold', async () => {
    await sendLowCallsAlert(freeTier(FREE_TIER_THRESHOLD));

    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('sends one email an hour', async () => {
    await Promise.all([sendLowCallsAlert(freeTier(50)), sendLowCallsAlert(freeTier(50))]);
    await sendLowCallsAlert(freeTier(49));

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('tries again on the next call when the email fails', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve('down'),
    });

    await sendLowCallsAlert(freeTier(50));
    await sendLowCallsAlert(freeTier(49));

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
