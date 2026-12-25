import { Ratelimit } from '@upstash/ratelimit';
import { db } from '@/lib/db/client';
import { logError } from '@/lib/errorLogger';
import { redis } from '@/lib/redis';

export const FREE_WINDOW_LIMIT = 8;
export const FREE_WINDOW_LIMIT_PER_ADDRESS = 24;
const FREE_WINDOW_MS = 4 * 60 * 60 * 1000;

const addressLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.fixedWindow(FREE_WINDOW_LIMIT_PER_ADDRESS, `${FREE_WINDOW_MS} ms`),
  prefix: 'chat-free-messages',
});

export interface UsageResult {
  allowed: boolean;
  source: 'free' | 'credits' | null;
  freeRemaining: number;
  creditsRemaining: number;
  windowResetsIn?: number;
}

interface UsageWindow {
  remaining: number;
  resetsIn: number;
}

const uncountedAddress = { allowed: true, remaining: FREE_WINDOW_LIMIT_PER_ADDRESS, resetsIn: 0 };

const checkAddress = async (
  address: string | null,
  countMessage: boolean
): Promise<UsageWindow & { allowed: boolean }> => {
  if (!address || !redis) return uncountedAddress;
  try {
    if (!countMessage) {
      const { remaining, reset } = await addressLimit.getRemaining(address);
      return { allowed: false, remaining, resetsIn: reset - Date.now() };
    }
    const { success, remaining, reset, reason } = await addressLimit.limit(address);
    if (reason === 'timeout') throw new Error('Redis did not answer in time');
    return { allowed: success, remaining, resetsIn: reset - Date.now() };
  } catch (error) {
    await logError(error, { action: 'chat-address-limit' });
    return uncountedAddress;
  }
};

const getResetsIn = (person: UsageWindow, address: UsageWindow): number => {
  if (person.remaining === address.remaining) return Math.max(person.resetsIn, address.resetsIn);
  return person.remaining < address.remaining ? person.resetsIn : address.resetsIn;
};

export const checkAndDeductUsage = async (
  anonymousId: string,
  address: string | null,
  personLimitOn: boolean
): Promise<UsageResult> => {
  const now = new Date();

  const user = await db.chatUser.upsert({
    where: { anonymousId },
    create: { anonymousId, freeUsedInWindow: 0 },
    update: {},
  });

  const currentWindowEnd =
    user.windowExpiresAt && user.windowExpiresAt > now ? user.windowExpiresAt : null;
  const windowExpiresAt = currentWindowEnd ?? new Date(now.getTime() + FREE_WINDOW_MS);
  const resetsIn = windowExpiresAt.getTime() - now.getTime();
  const personHasRoom =
    !personLimitOn || !currentWindowEnd || user.freeUsedInWindow < FREE_WINDOW_LIMIT;

  const addressWindow = await checkAddress(address, personHasRoom);

  if (personHasRoom && addressWindow.allowed) {
    if (!personLimitOn) {
      return {
        allowed: true,
        source: null,
        freeRemaining: Math.min(FREE_WINDOW_LIMIT, addressWindow.remaining),
        creditsRemaining: user.purchasedCredits,
        windowResetsIn: addressWindow.resetsIn,
      };
    }
    const updated = await db.chatUser.update({
      where: { id: user.id },
      data: currentWindowEnd
        ? { freeUsedInWindow: { increment: 1 } }
        : { freeUsedInWindow: 1, windowExpiresAt },
    });
    const personWindow = { remaining: FREE_WINDOW_LIMIT - updated.freeUsedInWindow, resetsIn };
    return {
      allowed: true,
      source: 'free',
      freeRemaining: Math.min(personWindow.remaining, addressWindow.remaining),
      creditsRemaining: updated.purchasedCredits,
      windowResetsIn: getResetsIn(personWindow, addressWindow),
    };
  }

  const windowResetsIn = personHasRoom
    ? addressWindow.resetsIn
    : getResetsIn({ remaining: 0, resetsIn }, addressWindow);

  if (user.purchasedCredits > 0) {
    const updated = await db.chatUser.update({
      where: { id: user.id },
      data: { purchasedCredits: { decrement: 1 } },
    });
    return {
      allowed: true,
      source: 'credits',
      freeRemaining: 0,
      creditsRemaining: updated.purchasedCredits,
      windowResetsIn,
    };
  }

  return {
    allowed: false,
    source: null,
    freeRemaining: 0,
    creditsRemaining: 0,
    windowResetsIn,
  };
};

export const refundUsage = async (
  anonymousId: string,
  source: 'free' | 'credits'
): Promise<void> => {
  if (source === 'free') {
    await db.chatUser.update({
      where: { anonymousId },
      data: { freeUsedInWindow: { decrement: 1 } },
    });
  } else {
    await db.chatUser.update({
      where: { anonymousId },
      data: { purchasedCredits: { increment: 1 } },
    });
  }
};
