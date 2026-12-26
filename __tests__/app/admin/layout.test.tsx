import AdminLayout from '@/app/admin/layout';

const mockFindSession = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: { adminSession: { findUnique: () => mockFindSession() } },
}));
jest.mock('next/headers', () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: 'token' }) }),
}));

describe('the admin pages', () => {
  it('are not found with no session', async () => {
    mockFindSession.mockResolvedValue(null);

    await expect(AdminLayout({ children: 'tools' })).rejects.toThrow(
      'NEXT_HTTP_ERROR_FALLBACK;404'
    );
  });

  it('open with a session', async () => {
    mockFindSession.mockResolvedValue({ expiresAt: new Date(Date.now() + 60_000) });

    expect((await AdminLayout({ children: 'tools' })).props.children).toBe('tools');
  });
});
