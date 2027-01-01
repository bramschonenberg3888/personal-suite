'use client';

import { useEffect } from 'react';
import { ACCENT_STORAGE_KEY } from '@/lib/settings/settings-shared';
import { useSettings } from './settings-provider';

// Puts the saved accent on <html>; the small script in the root layout does the same from the
// localStorage copy before the first paint.
export function AccentApplier() {
  const { accent } = useSettings();
  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accent);
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, accent);
    } catch {
      // private mode: the attribute alone is enough for this visit
    }
  }, [accent]);
  return null;
}
