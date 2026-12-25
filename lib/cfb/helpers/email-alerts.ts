import type { UserInfo } from 'cfbd';
import { sendEmail } from '@/lib/email';
import { notificationHtml } from '@/lib/email-templates';
import { logError } from '@/lib/errorLogger';

const ALERT_COOLDOWN_MS = 60 * 60 * 1000;

let lastAlertTimestamp: number | null = null;

const TIER_LIMITS: Record<number, number> = {
  0: 1000, // Free tier
  1: 5000, // Patreon Tier 1 ($1/month)
  2: 30000, // Patreon Tier 2 ($5/month)
  3: 75000, // Patreon Tier 3 ($10/month)
};

const TIER_THRESHOLD_PERCENTAGES: Record<number, number> = {
  0: 0.1, // 10% for Free tier
  1: 0.1, // 10% for Tier 1
  2: 0.05, // 5% for Tier 2
  3: 0.025, // 2.5% for Tier 3
};

export const getAlertThreshold = (patronLevel: number): number => {
  const tierLimit = TIER_LIMITS[patronLevel] ?? TIER_LIMITS[0];
  const percentage = TIER_THRESHOLD_PERCENTAGES[patronLevel] ?? TIER_THRESHOLD_PERCENTAGES[0];
  return Math.floor(tierLimit * percentage);
};

const sendLowCallsEmail = ({ patronLevel, remainingCalls }: UserInfo, threshold: number) =>
  sendEmail({
    from: 'api-alerts',
    subject: `[CFBD API] Low Remaining Calls: ${remainingCalls}`,
    html: notificationHtml('CFBD API Alert', [
      { label: 'Remaining Calls', value: String(remainingCalls) },
      { label: 'Patron Level', value: String(patronLevel) },
      { label: 'Threshold', value: String(threshold) },
      {
        label: 'Message',
        value: `CFBD API remaining calls are low: ${remainingCalls} (Patron Level: ${patronLevel})`,
      },
      { label: 'Timestamp', value: new Date().toISOString() },
    ]),
  });

export const sendLowCallsAlert = async (userInfo: UserInfo): Promise<void> => {
  const { remainingCalls, patronLevel } = userInfo;
  const threshold = getAlertThreshold(patronLevel);

  if (remainingCalls >= threshold) {
    return;
  }

  const now = Date.now();
  if (lastAlertTimestamp !== null && now - lastAlertTimestamp < ALERT_COOLDOWN_MS) {
    return;
  }

  lastAlertTimestamp = now;
  try {
    await sendLowCallsEmail(userInfo, threshold);
  } catch (error) {
    lastAlertTimestamp = null;
    await logError(error, {
      action: 'send-low-calls-alert',
      remainingCalls,
      threshold,
      patronLevel,
    });
  }
};
