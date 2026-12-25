import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { isAdminAllowed } from '@/lib/admin/is-admin-allowed';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdminAllowed(await cookies()))) notFound();

  return <div className="min-h-screen bg-base-200 p-4 md:p-8">{children}</div>;
}
