/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import AdminPage from '@/app/admin/page';

jest.mock('@/app/components/Common/StoreProvider', () => () => null);

const mockAdminFetch = jest.fn();
jest.mock('@/app/admin/hooks/useAdminFetch', () => ({ useAdminFetch: () => mockAdminFetch }));

const answer = (body: object, ok = true) => ({ ok, json: () => Promise.resolve(body) });

const CONFIG = answer({ environment: 'local', availableFixtureYears: [] });

const openWithRedisAnswer = (redisAnswer: () => Promise<unknown>) => {
  mockAdminFetch.mockImplementation((path: string) => {
    if (path === '/api/admin/redis-keys') return redisAnswer();
    return Promise.resolve(path === '/api/admin/config' ? CONFIG : null);
  });
  render(<AdminPage />);
};

describe('the Redis panel', () => {
  it('counts the keys it lists', async () => {
    const keys = [{ key: 'espn:nfl:ai-usage', ttl: 120, cachedAt: null }];
    openWithRedisAnswer(() => Promise.resolve(answer({ keys, count: 1 })));

    expect(await screen.findByText('Redis Cache (1 keys)')).toBeInTheDocument();
  });

  it('gives the reason the list could not be read, in place of the list', async () => {
    openWithRedisAnswer(() =>
      Promise.resolve(answer({ error: 'Failed to list keys: WRONGTYPE' }, false))
    );

    expect(await screen.findByTestId('redis-keys-error')).toHaveTextContent(
      'Failed to list keys: WRONGTYPE'
    );
    expect(screen.queryByText('No cached keys found')).not.toBeInTheDocument();
  });

  it('says so when no answer came', async () => {
    openWithRedisAnswer(() => Promise.reject(new Error('offline')));

    expect(await screen.findByTestId('redis-keys-error')).toHaveTextContent(
      'The list of keys could not be read'
    );
  });
});
