import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAllowedSession, getSession } from '@/lib/auth';

// Same guard as the dashboard, without the navigation: this page is a full-screen form
export default async function CaptureLayout({ children }: { children: React.ReactNode }) {
  const requestHeaders = await headers();
  if (!(await getAllowedSession(requestHeaders))) {
    const signedIn = (await getSession(requestHeaders)) !== null;
    redirect(signedIn ? '/login?error=not-allowed' : '/login');
  }
  return <>{children}</>;
}
