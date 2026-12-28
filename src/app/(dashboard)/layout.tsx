import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { getAllowedSession, getSession } from '@/lib/auth';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  if (!(await getAllowedSession(requestHeaders))) {
    const signedIn = (await getSession(requestHeaders)) !== null;
    redirect(signedIn ? '/login?error=not-allowed' : '/login');
  }

  return <AppShell>{children}</AppShell>;
}
