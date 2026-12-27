/**
 * @jest-environment jsdom
 */
import { render, screen, waitFor } from '@testing-library/react';
import type { SimulateResponse } from '@/app/store/api';
import ShareButton from '@/app/components/Simulation/ShareButton';

jest.mock('next/navigation', () => ({ useParams: () => ({ sport: 'cfb', conf: 'sec' }) }));
jest.mock('@/app/components/Common', () => ({ IconButton: () => null }));
jest.mock('@/app/store/hooks', () => ({ useAppSelector: () => 2025 }));

const simulation = (championship: [string, string]): SimulateResponse => ({
  standings: [],
  championship,
  tieLogs: [],
  tieFlowGraphs: [],
});

const PICKS = { g1: { homeScore: 7, awayScore: 14 } };

const originalFetch = global.fetch;

describe('ShareButton', () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shows a new link when the same picks give a new result', async () => {
    const links = ['http://localhost/results/first', 'http://localhost/results/second'];
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ url: links.shift() }) })
    ) as unknown as typeof fetch;

    const { rerender } = render(
      <ShareButton simulateResponse={simulation(['ALA', 'UGA'])} overrides={PICKS} />
    );
    await waitFor(() =>
      expect(screen.getByTestId('share-url-input')).toHaveValue('http://localhost/results/first')
    );
    rerender(<ShareButton simulateResponse={simulation(['LSU', 'UGA'])} overrides={PICKS} />);

    await waitFor(() =>
      expect(screen.getByTestId('share-url-input')).toHaveValue('http://localhost/results/second')
    );
  });
});
