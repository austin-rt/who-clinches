/**
 * @jest-environment jsdom
 */
import { renderHook } from '@testing-library/react';
import { useAdminFetch } from '@/app/admin/hooks/useAdminFetch';

const mockRouter = { refresh: jest.fn() };
jest.mock('next/navigation', () => ({ useRouter: () => mockRouter }));

const answerWith = (status: number) => {
  globalThis.fetch = jest.fn().mockResolvedValue({ status });
  const { result } = renderHook(() => useAdminFetch());
  return result.current('/api/admin/config');
};

describe('useAdminFetch', () => {
  beforeEach(() => jest.clearAllMocks());

  it('loads the open page again when the session has ended', async () => {
    await answerWith(404);

    expect(mockRouter.refresh).toHaveBeenCalledTimes(1);
  });

  it('gives no answer to read when the session has ended', async () => {
    expect(await answerWith(404)).toBeNull();
  });

  it('keeps the page and gives the answer on any other error', async () => {
    const res = await answerWith(500);

    expect([res?.status, mockRouter.refresh.mock.calls.length]).toEqual([500, 0]);
  });
});
