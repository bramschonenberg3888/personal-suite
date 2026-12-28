import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getSession, isAllowedUser, isAuthConfigured } from '@/lib/auth';
import { env } from '@/env';
import { SignInButton } from './sign-in-button';

export const metadata: Metadata = {
  title: 'Sign in | Personal Suite',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const { error } = await searchParams;
  const configured = isAuthConfigured();
  const session = configured ? await getSession(await headers()) : null;

  if (session && isAllowedUser(session.user, env.AUTH_ALLOWED_EMAIL)) {
    redirect('/');
  }

  const wrongAccount = session !== null;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">Personal Suite</h1>
          </CardTitle>
          <CardDescription>Sign in with your Google account to continue.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!configured ? (
            <p role="alert" className="text-destructive text-sm">
              Sign-in is not configured. Set BETTER_AUTH_SECRET, BETTER_AUTH_URL, AUTH_GOOGLE_ID,
              AUTH_GOOGLE_SECRET and AUTH_ALLOWED_EMAIL in .env, then restart the server.
            </p>
          ) : (
            <>
              {wrongAccount && (
                <p role="alert" className="text-destructive text-sm">
                  {session.user.email} does not have access to this app. Sign in with the allowed
                  account instead.
                </p>
              )}
              {!wrongAccount && error && (
                <p role="alert" className="text-destructive text-sm">
                  Sign-in failed. Please try again.
                </p>
              )}
              <SignInButton signOutFirst={wrongAccount} />
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
