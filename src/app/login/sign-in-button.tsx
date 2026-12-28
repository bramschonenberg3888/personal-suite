'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function SignInButton({ signOutFirst }: { signOutFirst: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = async () => {
    setPending(true);
    setError(null);
    if (signOutFirst) await authClient.signOut();
    const result = await authClient.signIn.social({
      provider: 'google',
      callbackURL: '/',
      errorCallbackURL: '/login',
    });
    // On success the browser is already navigating to Google.
    if (result.error) {
      setError(result.error.message ?? 'Could not start Google sign-in.');
      setPending(false);
    }
  };

  return (
    <div className="space-y-2">
      <Button className="w-full" onClick={signIn} disabled={pending}>
        {pending
          ? 'Redirecting…'
          : signOutFirst
            ? 'Use a different account'
            : 'Sign in with Google'}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
