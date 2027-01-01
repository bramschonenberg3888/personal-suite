'use client';

import { useMemo } from 'react';
import { resolveNav } from '@/lib/settings/settings-shared';
import { useSettings } from '@/components/settings/settings-provider';
import { navItems } from './nav-items';

export function useNavItems() {
  const settings = useSettings();
  return useMemo(() => resolveNav(settings, navItems), [settings]);
}
