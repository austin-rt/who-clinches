/**
 * @jest-environment jsdom
 */
import { act, render, screen } from '@testing-library/react';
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

const FIRST = 'http://localhost/results/first';
const SECOND = 'http://localhost/results/second';

const originalFetch = global.fetch;

const renderFirstResult = () => {
  const answers: ((response: unknown) => void)[] = [];
  global.fetch = jest.fn(
    () => new Promise((resolve) => answers.push(resolve))
  ) as unknown as typeof fetch;

  const { rerender } = render(
    <ShareButton simulateResponse={simulation(['ALA', 'UGA'])} overrides={PICKS} />
  );
  return {
    showSecondResult: () =>
      rerender(<ShareButton simulateResponse={simulation(['LSU', 'UGA'])} overrides={PICKS} />),
    answer: (request: number, url: string | null) =>
      act(async () => {
        answers[request]({ ok: url !== null, json: () => Promise.resolve({ url }) });
        await Promise.resolve();
      }),
  };
};

describe('ShareButton', () => {
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('shows a new link when the same picks give a new result', async () => {
    const { showSecondResult, answer } = renderFirstResult();
    await answer(0, FIRST);
    showSecondResult();
    await answer(1, SECOND);

    expect(screen.getByTestId('share-url-input')).toHaveValue(SECOND);
  });

  it('shows no link when the new result could not be saved', async () => {
    const { showSecondResult, answer } = renderFirstResult();
    await answer(0, FIRST);
    showSecondResult();
    await answer(1, null);

    expect(screen.queryByTestId('share-url-input')).not.toBeInTheDocument();
  });

  it('keeps the new link when the answer for the earlier result comes late', async () => {
    const { showSecondResult, answer } = renderFirstResult();
    showSecondResult();
    await answer(1, SECOND);
    await answer(0, FIRST);

    expect(screen.getByTestId('share-url-input')).toHaveValue(SECOND);
  });
});
