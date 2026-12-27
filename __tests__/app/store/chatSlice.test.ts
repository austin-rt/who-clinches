import chatReducer, {
  restoreFreeMessages,
  setEmail,
  setIsMaintainer,
  setSignInLinkSent,
  setUsage,
  signOut,
} from '@/app/store/chatSlice';

const usedUp = setUsage({
  freeRemaining: 0,
  creditsRemaining: 3,
  source: null,
  windowResetsAt: 1,
});

const after = (...actions: Parameters<typeof chatReducer>[1][]) =>
  actions.reduce(chatReducer, chatReducer(undefined, { type: 'start' }));

describe('the chat state', () => {
  it('has every free message and the same credits once the wait ends', () => {
    expect(after(usedUp, restoreFreeMessages()).usage).toEqual({
      freeRemaining: 2,
      creditsRemaining: 3,
      source: null,
    });
  });

  it('has the count of a new visitor after signing out', () => {
    expect(after(setEmail('fan@example.com'), usedUp, signOut())).toMatchObject({
      email: null,
      usage: { freeRemaining: 2, creditsRemaining: 0 },
    });
  });

  it.each([
    ['the maintainer signs out', signOut()],
    ['another address signs in', setEmail('other@example.com')],
  ])('is no longer in maintainer mode once %s', (_, action) => {
    const signedIn = [setEmail('fan@example.com'), setIsMaintainer(true)];

    expect(after(...signedIn, action).isMaintainer).toBe(false);
  });

  it('stays in maintainer mode when the same address is confirmed', () => {
    const fan = setEmail('fan@example.com');

    expect(after(fan, setIsMaintainer(true), fan).isMaintainer).toBe(true);
  });

  it('is not signed in when a link was sent', () => {
    expect(after(setSignInLinkSent(true)).email).toBeNull();
  });

  it('waits for no link once signed in', () => {
    expect(after(setSignInLinkSent(true), setEmail('fan@example.com')).signInLinkSent).toBe(false);
  });
});
