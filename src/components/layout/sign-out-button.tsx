'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const signOut = async () => {
    setPending(true);
    await authClient.signOut();
    router.replace('/login');
    router.refresh();
  };

  return (
    <Button
      variant="ghost"
      className="w-full justify-start gap-3"
      onClick={signOut}
      disabled={pending}
    >
      <LogOut aria-hidden="true" className="h-4 w-4" />
      <span>Sign out</span>
    </Button>
  );
}
