/**
 * @jest-environment jsdom
 */
import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { db } from '@/lib/db/client';
import OGImage from '@/app/results/[id]/opengraph-image';

jest.mock('next/og', () => ({
  ImageResponse: function (this: { element: ReactElement }, element: ReactElement) {
    this.element = element;
  },
}));
jest.mock('@/lib/db/client', () => ({ db: { simulationSnapshot: { findUnique: jest.fn() } } }));

const team = (teamId: string, rank: number) => ({
  teamId,
  rank,
  abbrev: teamId,
  displayName: teamId,
  logo: 'https://a.espncdn.com/i/teamlogos/ncaa/500/245.png',
  confRecord: { wins: 7, losses: 1 },
});

const SHARED = {
  conf: 'sec',
  season: 2025,
  payload: {
    output: { championship: ['UGA', 'BAMA'], standings: [team('UGA', 1), team('BAMA', 2)] },
  },
};

const previewOf = async (snapshot: typeof SHARED | null) => {
  (db.simulationSnapshot.findUnique as jest.Mock).mockResolvedValue(snapshot);
  const response = await OGImage({ params: Promise.resolve({ id: 'shared' }) });
  return render((response as unknown as { element: ReactElement }).element).container
    .firstElementChild as HTMLElement;
};

const boxesTheRendererRefuses = (preview: HTMLElement) =>
  [preview, ...preview.querySelectorAll<HTMLElement>('div')]
    .filter((box) => box.childNodes.length > 1 && box.style.display !== 'flex')
    .map((box) => box.textContent);

describe('the preview image of a shared result', () => {
  it('has no box the image renderer refuses to draw', async () => {
    expect(boxesTheRendererRefuses(await previewOf(SHARED))).toEqual([]);
  });

  it('names the conference and season', async () => {
    expect((await previewOf(SHARED)).textContent).toContain('SEC 2025');
  });

  it('draws the dark set of logos on its dark background', async () => {
    const logos = [...(await previewOf(SHARED)).querySelectorAll('img')].map(({ src }) => src);

    expect(logos).toEqual(Array(4).fill('https://a.espncdn.com/i/teamlogos/ncaa/500-dark/245.png'));
  });

  it('says when the result does not exist', async () => {
    expect((await previewOf(null)).textContent).toBe('Simulation Not Found');
  });
});
