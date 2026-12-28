import { withConnectionTimeouts } from '@/lib/db/connection-url';

describe('withConnectionTimeouts', () => {
  it('waits 15 seconds for a connection, and longer for a place in the pool', () => {
    expect(withConnectionTimeouts('postgresql://user:p%40ss@db.example.com/app')).toBe(
      'postgresql://user:p%40ss@db.example.com/app?connect_timeout=15&pool_timeout=20'
    );
  });

  it('keeps the other settings of the address and replaces a shorter wait', () => {
    expect(
      withConnectionTimeouts('postgresql://db.example.com/app?connect_timeout=5&sslmode=require')
    ).toBe('postgresql://db.example.com/app?connect_timeout=15&sslmode=require&pool_timeout=20');
  });

  it('keeps a longer wait set in the address', () => {
    expect(
      withConnectionTimeouts('postgresql://db.example.com/app?connect_timeout=30&pool_timeout=45')
    ).toBe('postgresql://db.example.com/app?connect_timeout=30&pool_timeout=45');
  });

  it('keeps a wait of 0, which sets no limit', () => {
    expect(
      withConnectionTimeouts('postgresql://db.example.com/app?connect_timeout=0&pool_timeout=0')
    ).toBe('postgresql://db.example.com/app?connect_timeout=0&pool_timeout=0');
  });

  it('gives no address when none is set', () => {
    expect(withConnectionTimeouts(undefined)).toBeUndefined();
  });
});
