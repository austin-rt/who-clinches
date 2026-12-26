import { db } from '@/lib/db/client';
import { sendEmail } from '@/lib/email';
import { magicLinkHtml } from '@/lib/email-templates';
import { getEnvironmentLabel } from '@/lib/admin/is-admin-allowed';

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
const MAGIC_LINK_WAIT_MS = 2 * 60 * 1000;

const SITE_URLS = {
  production: 'https://whoclinches.com',
  preview: 'https://preview.whoclinches.com',
  local: 'http://localhost:3000',
};

export const getSiteUrl = (): string => SITE_URLS[getEnvironmentLabel()];

export const createMagicLink = async (email: string): Promise<string> => {
  const token = crypto.randomUUID();
  await db.magicLink.create({
    data: {
      token,
      email: email.toLowerCase().trim(),
      expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS),
    },
  });
  return token;
};

export const wasLinkJustSent = async (email: string): Promise<boolean> => {
  const sent = await db.magicLink.count({
    where: { email, createdAt: { gt: new Date(Date.now() - MAGIC_LINK_WAIT_MS) } },
  });
  return sent > 0;
};

export const verifyMagicLink = async (token: string): Promise<string | null> => {
  const now = new Date();
  const [link] = await db.magicLink.updateManyAndReturn({
    where: { token, usedAt: null, expiresAt: { gte: now } },
    data: { usedAt: now },
  });
  return link?.email ?? null;
};

export const sendMagicLinkEmail = async (email: string, token: string): Promise<void> => {
  const verifyUrl = `${getSiteUrl()}/auth/verify?token=${token}`;

  if (getEnvironmentLabel() === 'local') process.stdout.write(`Sign-in link: ${verifyUrl}\n`);

  await sendEmail({
    to: email,
    subject: 'Claim your credits — Who Clinches',
    html: magicLinkHtml(verifyUrl),
  });
};

export const claimPendingDonations = async (email: string, chatUserId: string): Promise<number> => {
  const normalizedEmail = email.toLowerCase().trim();
  const unclaimed = await db.donation.findMany({
    where: { email: normalizedEmail, chatUserId: null },
  });

  if (unclaimed.length === 0) return 0;

  const totalCredits = unclaimed.reduce((sum, d) => sum + d.credits, 0);

  await db.$transaction([
    db.donation.updateMany({
      where: { id: { in: unclaimed.map((d) => d.id) } },
      data: { chatUserId },
    }),
    db.chatUser.update({
      where: { id: chatUserId },
      data: { purchasedCredits: { increment: totalCredits } },
    }),
  ]);

  return totalCredits;
};
