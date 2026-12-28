/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import chatReducer from '@/app/store/chatSlice';
import UserMenu from '@/app/components/Layout/UserMenu';

const mockRefresh = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

const createStore = (email: string | null = null) =>
  configureStore({
    reducer: { chat: chatReducer },
    preloadedState: {
      chat: {
        sessions: [],
        activeSessionIndex: 0,
        email,
        signInLinkSent: false,
        isMaintainer: false,
        usage: null,
        history: [],
        drawerOpen: false,
      },
    },
  });

const renderWithStore = (email: string | null = null) => {
  const store = createStore(email);
  globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => ({ email }) });
  return render(
    <Provider store={store}>
      <UserMenu isNonProd={false} />
    </Provider>
  );
};

describe('UserMenu', () => {
  it('renders sign-in button when not authenticated', () => {
    renderWithStore();
    expect(screen.getByLabelText('Sign in')).toBeInTheDocument();
  });

  it('renders user menu button when authenticated', () => {
    renderWithStore('user@test.com');
    expect(screen.getByLabelText('User menu')).toBeInTheDocument();
  });

  it('shows email input popover on click when not authenticated', () => {
    renderWithStore();
    fireEvent.click(screen.getByLabelText('Sign in'));
    expect(screen.getByPlaceholderText('Sign in with email')).toBeInTheDocument();
    expect(screen.getByText('Sign in')).toBeInTheDocument();
  });

  it('shows email and sign out dropdown on click when authenticated', () => {
    renderWithStore('user@test.com');
    fireEvent.click(screen.getByLabelText('User menu'));
    expect(screen.getByText('user@test.com')).toBeInTheDocument();
    expect(screen.getByText('Sign out')).toBeInTheDocument();
  });

  const signOutFailsWithSession = async (email: string | null) => {
    renderWithStore('user@test.com');
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    jest
      .mocked(globalThis.fetch)
      .mockImplementation((_url, init) =>
        Promise.resolve(
          init?.method === 'DELETE'
            ? ({ ok: false, status: 500 } as Response)
            : ({ ok: true, json: () => Promise.resolve({ email }) } as Response)
        )
      );
    fireEvent.click(screen.getByLabelText('User menu'));
    fireEvent.click(screen.getByText('Sign out'));
  };

  it('signs out after a failed sign-out answer when the session is gone', async () => {
    await signOutFailsWithSession(null);

    expect(await screen.findByLabelText('Sign in')).toBeInTheDocument();
  });

  it('stays signed in and says so after a failed sign-out answer when the session is still there', async () => {
    await signOutFailsWithSession('user@test.com');

    expect(await screen.findByTestId('sign-in-notice')).toHaveTextContent(
      'Could not sign out. Try again.'
    );
  });

  it('offers another address after a link was sent', () => {
    const store = createStore();
    store.dispatch({ type: 'chat/setSignInLinkSent', payload: true });
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: () => ({ email: null }) });
    render(
      <Provider store={store}>
        <UserMenu isNonProd={false} />
      </Provider>
    );
    fireEvent.click(screen.getByLabelText('Sign in'));

    fireEvent.click(screen.getByTestId('sign-in-another'));

    expect(screen.getByPlaceholderText('Sign in with email')).toBeInTheDocument();
  });

  it('loads the open page again once signed out', async () => {
    renderWithStore('user@test.com');
    fireEvent.click(screen.getByLabelText('User menu'));
    fireEvent.click(screen.getByText('Sign out'));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
  });

  it('hides popover when not clicked', () => {
    renderWithStore();
    expect(screen.queryByPlaceholderText('Sign in with email')).not.toBeInTheDocument();
  });

  it('hides dropdown when not clicked', () => {
    renderWithStore('user@test.com');
    expect(screen.queryByText('Sign out')).not.toBeInTheDocument();
  });

  it('closes on Escape and gives the focus back to its button', () => {
    renderWithStore();
    fireEvent.click(screen.getByTestId('sign-in-btn'));

    fireEvent.keyDown(screen.getByTestId('sign-in-email-input'), { key: 'Escape' });

    expect(screen.queryByTestId('sign-in-popover')).not.toBeInTheDocument();
    expect(screen.getByTestId('sign-in-btn')).toHaveFocus();
  });

  it('disables submit when email input is empty', () => {
    renderWithStore();
    fireEvent.click(screen.getByLabelText('Sign in'));
    const submitBtn = screen.getAllByText('Sign in').find((el) => el.closest('form'));
    expect(submitBtn).toBeDisabled();
  });

  it('enables submit when email input has value', () => {
    renderWithStore();
    fireEvent.click(screen.getByLabelText('Sign in'));
    fireEvent.change(screen.getByPlaceholderText('Sign in with email'), {
      target: { value: 'test@example.com' },
    });
    const buttons = screen.getAllByText('Sign in');
    const submitBtn = buttons.find((b) => b.tagName === 'BUTTON' && b.closest('form'));
    expect(submitBtn).not.toBeDisabled();
  });
});
