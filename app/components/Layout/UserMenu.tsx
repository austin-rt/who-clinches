'use client';

import { useCallback, useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { HiUser } from 'react-icons/hi2';
import { useSignInLink } from '@/app/hooks/useSignInLink';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';
import { setEmail as setReduxEmail, signOut } from '@/app/store/chatSlice';
import { cn } from '@/lib/utils';

interface Notice {
  text: string;
  isError: boolean;
}

const LINK_ERRORS: Record<string, string> = {
  expired: 'This sign-in link has expired or was already used.',
  invalid: 'This sign-in link is incomplete.',
};

interface Session {
  email: string | null;
}

const nextStep = (openedLink: Notice, session: Session | null): string => {
  if (!openedLink.isError) return session ? '' : 'Reload the page to finish signing in.';
  return session?.email ? 'You are already signed in.' : 'Ask for a new one here.';
};

const takeNoticeFromAddress = (): Notice | null => {
  const params = new URLSearchParams(window.location.search);
  const auth = params.get('auth');
  if (!auth) return null;
  const credited = params.get('credited');
  params.delete('auth');
  params.delete('credited');
  const rest = params.toString();
  window.history.replaceState({}, '', `${window.location.pathname}${rest && `?${rest}`}`);

  if (auth === 'success') {
    const text = credited ? `Email verified! ${credited} credits added.` : 'Email verified!';
    return { text, isError: false };
  }
  return Object.hasOwn(LINK_ERRORS, auth) ? { text: LINK_ERRORS[auth], isError: true } : null;
};

const UserMenu = ({ isNonProd }: { isNonProd: boolean }) => {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const email = useAppSelector((s) => s.chat.email);
  const signInLink = useSignInLink();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const askWhoIsSignedIn = useCallback(async () => {
    const response = await fetch('/api/chat/auth').catch(() => null);
    if (!response?.ok) return null;
    const session = (await response.json()) as Session;
    dispatch(setReduxEmail(session.email));
    return session;
  }, [dispatch]);

  useEffect(() => {
    const openedLink = takeNoticeFromAddress();
    void askWhoIsSignedIn().then((session) => {
      if (!openedLink) return;
      const text = [openedLink.text, nextStep(openedLink, session)].filter(Boolean).join(' ');
      setNotice({ ...openedLink, text });
      setOpen(true);
    });
  }, [askWhoIsSignedIn]);

  useEffect(() => {
    if (!signInLink.sent) return;
    const check = () => void askWhoIsSignedIn();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [signInLink.sent, askWhoIsSignedIn]);

  const closeMenu = () => {
    setOpen(false);
    setNotice(null);
  };

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) closeMenu();
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      closeMenu();
      menuRef.current?.querySelector('button')?.focus();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const toggleMenu = () => (open ? closeMenu() : setOpen(true));

  const handleSignOut = async () => {
    const response = await fetch('/api/chat/auth', { method: 'DELETE' }).catch(() => null);
    const signedOut = response?.ok || (response && (await askWhoIsSignedIn())?.email === null);
    if (!signedOut) {
      setNotice({ text: 'Could not sign out. Try again.', isError: true });
      return;
    }
    dispatch(signOut());
    closeMenu();
    router.refresh();
  };

  const noticeLine = notice && (
    <p
      role="status"
      className={cn(
        'px-3 py-1 text-center text-xs',
        notice.isError ? 'text-error' : 'text-success'
      )}
      data-testid="sign-in-notice"
    >
      {notice.text}
    </p>
  );

  if (email) {
    return (
      <div className="relative" ref={menuRef}>
        <button
          onClick={toggleMenu}
          className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
            isNonProd
              ? 'bg-white/20 text-white hover:bg-white/30'
              : 'hover:bg-base-content/20 bg-base-300 text-base-content'
          }`}
          aria-label="User menu"
          data-testid="user-menu-btn"
        >
          <HiUser className="h-4 w-4" />
        </button>
        {open && (
          <div
            className="absolute right-0 top-full z-50 mt-2 w-56 rounded-lg border border-base-300 bg-base-100 py-2 shadow-lg"
            data-testid="user-menu-dropdown"
          >
            {noticeLine}
            <p className="text-base-content/50 truncate px-3 py-1 text-xs" data-testid="user-email">
              {email}
            </p>
            <div className="my-1 border-t border-base-300" />
            <button
              onClick={() => void handleSignOut()}
              className="w-full px-3 py-1.5 text-left text-sm text-base-content hover:bg-base-200"
              data-testid="sign-out-btn"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={toggleMenu}
        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
          isNonProd
            ? 'bg-white/20 text-white hover:bg-white/30'
            : 'text-base-content/50 hover:bg-base-content/20 bg-base-300'
        }`}
        aria-label="Sign in"
        data-testid="sign-in-btn"
      >
        <HiUser className="h-4 w-4" />
      </button>
      {open && (
        <div
          className="absolute right-0 top-full z-50 mt-2 flex w-64 flex-col gap-2 rounded-lg border border-base-300 bg-base-100 p-3 shadow-lg"
          data-testid="sign-in-popover"
        >
          {noticeLine}
          {signInLink.sent ? (
            <>
              <p className="text-center text-xs text-success" data-testid="sign-in-success">
                Check your email for a sign-in link.
              </p>
              <button
                type="button"
                onClick={signInLink.useAnotherAddress}
                className="text-center text-xs text-base-content underline underline-offset-2"
                data-testid="sign-in-another"
              >
                Use another email
              </button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setNotice(null);
                void signInLink.send();
              }}
              className="flex items-stretch"
            >
              <input
                type="email"
                value={signInLink.address}
                onChange={(e) => signInLink.setAddress(e.target.value)}
                placeholder="Sign in with email"
                data-testid="sign-in-email-input"
                className="min-w-0 flex-1 rounded-l-md border border-r-0 border-base-300 bg-base-100 px-3 py-1.5 text-sm outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={signInLink.sending || !signInLink.address}
                data-testid="sign-in-submit"
                className="btn btn-primary btn-sm whitespace-nowrap rounded-l-none rounded-r-md"
              >
                {signInLink.sending ? '...' : 'Sign in'}
              </button>
            </form>
          )}
          {signInLink.error && (
            <p role="alert" className="text-center text-xs text-error" data-testid="sign-in-error">
              {signInLink.error}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default UserMenu;
