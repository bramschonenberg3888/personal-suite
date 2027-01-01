'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useTRPC } from '@/trpc/client';
import { navItems } from '@/components/layout/nav-items';
import { resolveStartPage } from '@/lib/settings/settings-shared';

// The installed app opens here (manifest start_url) and moves on to the page chosen in Settings
export default function StartPage() {
  const trpc = useTRPC();
  const router = useRouter();
  const { data, isError } = useQuery(trpc.settings.get.queryOptions());

  useEffect(() => {
    if (data) {
      router.replace(
        resolveStartPage(
          data,
          navItems.map((i) => i.href)
        )
      );
    } else if (isError) {
      router.replace('/hours');
    }
  }, [data, isError, router]);

  return <p className="text-muted-foreground p-6 text-sm">Loading…</p>;
}
