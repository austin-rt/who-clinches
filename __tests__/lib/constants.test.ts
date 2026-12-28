import { getConferenceMetadata, isValidConference } from '@/lib/constants';

describe('a conference name from the address', () => {
  it.each(['cfb', 'nfl'] as const)('is refused in %s when every object inherits it', (sport) => {
    expect(isValidConference('constructor', sport)).toBe(false);
  });

  it('is refused with no sport when every object inherits it', () => {
    expect(isValidConference('toString')).toBe(false);
  });

  it('has no details when every object inherits it', () => {
    expect(getConferenceMetadata('constructor')).toBeNull();
  });

  it('is accepted in its own sport only', () => {
    expect([
      isValidConference('sec', 'cfb'),
      isValidConference('sec', 'nfl'),
      isValidConference('afc', 'nfl'),
      isValidConference('afc', 'cfb'),
    ]).toEqual([true, false, true, false]);
  });
});
