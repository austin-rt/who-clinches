/**
 * @jest-environment jsdom
 */
import { render } from '@testing-library/react';
import VenueInfo from '@/app/components/Game/VenueInfo';

const lineFor = (fullName: string, city: string, state: string) =>
  render(<VenueInfo venue={{ fullName, city, state, timezone: '' }} />).container.textContent;

describe('VenueInfo', () => {
  it('names the city and state after the stadium', () => {
    expect(lineFor('Tiger Stadium (LA)', 'Baton Rouge', 'LA')).toBe(
      'Tiger Stadium (LA) • Baton Rouge, LA'
    );
  });

  it('names them once when the stadium name holds them', () => {
    expect(lineFor('Memorial Stadium (Norman, OK)', 'Norman', 'OK')).toBe(
      'Memorial Stadium (Norman, OK)'
    );
  });
});
