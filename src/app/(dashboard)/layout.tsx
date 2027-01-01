import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/layout/app-shell';
import { getAllowedSession, getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { DEFAULT_USER_ID } from '@/trpc/init';
import { loadSettings } from '@/lib/settings/settings';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  if (!(await getAllowedSession(requestHeaders))) {
    const signedIn = (await getSession(requestHeaders)) !== null;
    redirect(signedIn ? '/login?error=not-allowed' : '/login');
  }

  const settings = await loadSettings(db, DEFAULT_USER_ID);
  return <AppShell settings={settings}>{children}</AppShell>;
}
