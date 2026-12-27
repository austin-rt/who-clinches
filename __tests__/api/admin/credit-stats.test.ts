/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/admin/credit-stats/route';

const mockFan = { id: 'fan', purchasedCredits: 0 };

jest.mock('@/lib/redis', () => ({ redis: null }));
jest.mock('@/lib/admin/is-admin-allowed', () => ({ isAdminAllowed: () => true }));
jest.mock('@/lib/db/client', () => ({
  db: {
    chatUser: {
      findUnique: () => Promise.resolve({ ...mockFan }),
      update: ({
        data: { purchasedCredits: by },
      }: {
        data: { purchasedCredits: { increment?: number; decrement?: number } };
      }) => {
        mockFan.purchasedCredits += (by.increment ?? 0) - (by.decrement ?? 0);
        return Promise.resolve({ ...mockFan });
      },
    },
  },
}));

const change = async (action: 'grant' | 'revoke', amount: number, balance: number) => {
  mockFan.purchasedCredits = balance;
  const response = await POST(
    new NextRequest('https://example.com/api/admin/credit-stats', {
      method: 'POST',
      body: JSON.stringify({ action, identifier: 'fan@example.com', amount }),
    })
  );
  const { credits } = await response.json();
  return { credits, balance: mockFan.purchasedCredits };
};

describe('POST /api/admin/credit-stats', () => {
  it('gives the credits of a grant', async () => {
    expect(await change('grant', 5, 2)).toEqual({ credits: 5, balance: 7 });
  });

  it('takes the credits of a revoke', async () => {
    expect(await change('revoke', 3, 5)).toEqual({ credits: 3, balance: 2 });
  });

  it('leaves 0 when a revoke is larger than the balance', async () => {
    expect(await change('revoke', 10, 5)).toEqual({ credits: 5, balance: 0 });
  });
});
