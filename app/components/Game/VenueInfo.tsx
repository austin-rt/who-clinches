'use client';

import { GameLean } from '@/lib/types';

interface VenueInfoProps {
  venue: GameLean['venue'];
}

const VenueInfo = ({ venue }: VenueInfoProps) => {
  const place = venue.city && venue.state && `${venue.city}, ${venue.state}`;

  return (
    <div data-testid="venue">
      {venue.fullName}
      {place && !venue.fullName.includes(place) && ` • ${place}`}
    </div>
  );
};

export default VenueInfo;
