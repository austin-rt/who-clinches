'use client';

import { GameLean } from '@/lib/types';

interface VenueInfoProps {
  venue: GameLean['venue'];
}

const VenueInfo = ({ venue }: VenueInfoProps) => {
  return (
    <div data-testid="venue">
      {venue.fullName}
      {venue.city && venue.state && ` • ${venue.city}, ${venue.state}`}
    </div>
  );
};

export default VenueInfo;
