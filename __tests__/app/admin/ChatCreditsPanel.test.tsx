/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ChatCreditsPanel from '@/app/admin/components/ChatCreditsPanel';

jest.mock('@/app/components/Common/StoreProvider', () => () => null);

const mockAdminFetch = jest.fn();
jest.mock('@/app/admin/hooks/useAdminFetch', () => ({ useAdminFetch: () => mockAdminFetch }));

const NO_STATS = {
  users: [],
  totalDonations: 0,
  totalDonationAmount: 0,
  providerCooldownUntil: null,
};

const onRefresh = jest.fn();

const scrolled = jest.fn();
Element.prototype.scrollIntoView = function (this: Element, options) {
  scrolled(this.getAttribute('data-testid'), options);
};

const grantFive = () => {
  render(<ChatCreditsPanel creditStats={NO_STATS} onRefresh={onRefresh} showMessage={() => {}} />);
  fireEvent.change(screen.getByTestId('credit-grant-id'), { target: { value: 'fan@example.com' } });
  fireEvent.change(screen.getByTestId('credit-grant-amount'), { target: { value: '5' } });
  fireEvent.click(screen.getByTestId('credit-grant'));
};

const expectAnswer = (text: string) =>
  waitFor(() => expect(screen.getByTestId('credit-action-answer')).toHaveTextContent(text));

describe('ChatCreditsPanel', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the new balance under the buttons after a grant', async () => {
    mockAdminFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ credits: 5, newBalance: 12 }),
    });

    grantFive();

    await expectAnswer('Granted 5 credits → balance: 12');
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it('scrolls its answer into view, so a button low on the screen still shows it', async () => {
    mockAdminFetch.mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: 'User not found' }),
    });

    grantFive();

    await expectAnswer('User not found');
    expect(scrolled).toHaveBeenCalledWith('credit-action-answer', { block: 'nearest' });
  });

  it('shows why a grant was refused, and refreshes nothing', async () => {
    mockAdminFetch.mockResolvedValue({
      ok: false,
      json: () => Promise.resolve({ error: 'User not found' }),
    });

    grantFive();

    await expectAnswer('User not found');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('sends how many credits to revoke', () => {
    mockAdminFetch.mockReturnValue(new Promise(() => {}));
    render(
      <ChatCreditsPanel creditStats={NO_STATS} onRefresh={onRefresh} showMessage={() => {}} />
    );
    fireEvent.change(screen.getByTestId('credit-revoke-id'), {
      target: { value: 'fan@example.com' },
    });
    fireEvent.change(screen.getByTestId('credit-revoke-amount'), { target: { value: '3' } });

    fireEvent.click(screen.getByTestId('credit-revoke'));

    expect(JSON.parse(mockAdminFetch.mock.calls[0][1].body)).toEqual({
      action: 'revoke',
      identifier: 'fan@example.com',
      amount: 3,
    });
  });

  it('says the request failed when no answer came', async () => {
    mockAdminFetch.mockRejectedValue(new Error('offline'));

    grantFive();

    await expectAnswer('Request failed');
  });
});
