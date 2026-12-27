'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { parseFilter } from '@/app/nfl/utils';
import { isValidConference, isValidSport } from '@/lib/constants';

interface BreadcrumbSegment {
  label: string;
  path: string;
  hasPage: boolean;
}

const hasPageAt = ([sport, ...rest]: string[]): boolean => {
  if (!isValidSport(sport)) return false;
  if (rest.length === 0) return true;
  if (sport === 'nfl') return parseFilter(rest) !== null;
  return rest.length === 1 && isValidConference(rest[0], sport);
};

const buildSegments = (pathname: string): BreadcrumbSegment[] => {
  const parts = pathname.split('/').filter(Boolean);
  return [
    { label: 'HOME', path: '/', hasPage: true },
    ...parts.map((part, i) => ({
      label: part.toUpperCase(),
      path: '/' + parts.slice(0, i + 1).join('/'),
      hasPage: hasPageAt(parts.slice(0, i + 1)),
    })),
  ];
};

const Breadcrumb = () => {
  const pathname = usePathname();
  const segments = buildSegments(pathname);

  if (segments.length === 0) return null;

  return (
    <div className="border-b border-stroke-alt bg-base-100">
      <div className="container mx-auto px-4 py-2">
        <nav data-testid="breadcrumb" className="flex items-center gap-1.5 text-sm">
          {segments.map((seg, i) => {
            const isLast = i === segments.length - 1;
            return (
              <span key={seg.path} className="flex items-center gap-1.5">
                {i > 0 && <span className="text-base-content/30">•</span>}
                {seg.hasPage && !isLast ? (
                  <Link
                    href={seg.path}
                    className="text-base-content/60 transition-colors hover:text-base-content hover:underline"
                  >
                    {seg.label}
                  </Link>
                ) : (
                  <span
                    className={isLast ? 'font-medium text-base-content' : 'text-base-content/60'}
                  >
                    {seg.label}
                  </span>
                )}
              </span>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

export default Breadcrumb;
