import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page Not Found | Who Clinches',
};

const NotFoundPage = () => (
  <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-4 text-center">
    <h1 data-testid="not-found-heading" className="text-2xl font-bold text-base-content">
      Page not found
    </h1>
    <p className="max-w-md text-sm text-base-content">There is no page at this address.</p>
    <Link
      data-testid="not-found-home"
      href="/"
      className="rounded-lg border border-stroke px-4 py-2 text-sm font-medium text-base-content transition-colors hover:bg-base-200"
    >
      Go home
    </Link>
  </div>
);

export default NotFoundPage;
