/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import Breadcrumb from '@/app/components/Layout/Breadcrumb';

const mockPathname = jest.fn();
jest.mock('next/navigation', () => ({ usePathname: () => mockPathname() }));

const linksOn = (pathname: string) => {
  mockPathname.mockReturnValue(pathname);
  render(<Breadcrumb />);
  return screen.getAllByRole('link').map((link) => link.getAttribute('href'));
};

describe('the breadcrumb', () => {
  it('links only home on a shared result, since the results have no page of their own', () => {
    expect(linksOn('/results/abc123')).toEqual(['/']);
  });

  it('still names the part with no page', () => {
    linksOn('/results/abc123');

    expect(screen.getByTestId('breadcrumb')).toHaveTextContent('HOME•RESULTS•ABC123');
  });

  it('links every page above an NFL team', () => {
    expect(linksOn('/nfl/nfc/north/chi')).toEqual(['/', '/nfl', '/nfl/nfc', '/nfl/nfc/north']);
  });

  it('links no part under a name that is not a conference', () => {
    expect(linksOn('/cfb/anything/more')).toEqual(['/', '/cfb']);
  });

  it('links no part below a college conference', () => {
    expect(linksOn('/cfb/sec/foo/bar')).toEqual(['/', '/cfb', '/cfb/sec']);
  });

  it('links no part under a name that is not an NFL division', () => {
    expect(linksOn('/nfl/nfc/foo/bar')).toEqual(['/', '/nfl', '/nfl/nfc']);
  });
});
